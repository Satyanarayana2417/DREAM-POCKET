/**
 * WhatsApp-style group extras for the group chat (Chat K, 2026-12-13): system messages in the chat
 * ("X added Y", "Y joined using this group's invite link", "X sent Y message history that starts on
 * <date>"), Send history, Group permissions, join requests, invite link / QR sheet, Exit group and
 * Report group. Data calls live in src/lib/data.ts; who may do what in src/lib/group-perms.ts and
 * firestore.rules.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Check, Clock, History, LogOut, ShieldCheck, ThumbsDown, UserPlus, X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Avatar } from "@/components/AppShell";
import { InviteLinkPanel } from "@/components/AddFamilyMemberDialog";
import { formatDate, t, tRich } from "@/lib/i18n";
import { friendlyError, netWrite } from "@/lib/net-errors";
import {
  answerJoinRequest,
  leaveFamily,
  reportFamily,
  saveGroupPerms,
  setMemberHistory,
  subscribeJoinRequests,
  type JoinRequest,
  type ReportReason,
} from "@/lib/data";
import { permsOf, type GroupPerms } from "@/lib/group-perms";
import { themeById } from "@/lib/chat-themes";
import type { Family, FamilyEvent } from "@/lib/expense-utils";

const fmtDay = (ms: number) => formatDate(ms, { day: "numeric", month: "short", year: "numeric" });
const fmtTime = (ms: number) => formatDate(ms, { hour: "numeric", minute: "2-digit" });

/* ------------------------------------------------------------ system messages */

/** The text of one system message, from the viewer's side ("You added Sita"). */
export function eventText(ev: FamilyEvent, me: string | undefined, nameOf: (uid: string) => string): string {
  const who = (uid?: string) => (uid && uid === me ? t("You") : nameOf(uid ?? ""));
  const user = who(ev.user);
  switch (ev.type) {
    case "added":
      return ev.by === me ? t("You added {name}", { name: user }) : ev.user === me ? t("{name} added you", { name: who(ev.by) }) : t("{by} added {name}", { by: who(ev.by), name: user });
    case "joined":
      if (ev.via === "qr") return ev.user === me ? t("You joined using this group's QR code") : t("{name} joined using this group's QR code", { name: user });
      return ev.user === me ? t("You joined using this group's invite link") : t("{name} joined using this group's invite link", { name: user });
    case "history": {
      const date = ev.from ? fmtDay(Date.parse(`${ev.from}T00:00:00`)) : "";
      if (ev.by === me) return t("You sent {name} message history that starts on {date}", { name: user, date });
      if (ev.user === me) return t("{by} sent you message history that starts on {date}", { by: who(ev.by), date });
      return t("{by} sent {name} message history that starts on {date}", { by: who(ev.by), name: user, date });
    }
    case "left":
      return ev.user === me ? t("You left") : t("{name} left", { name: user });
    case "admin":
      return ev.user === me ? t("You're now an admin") : t("{name} is now the admin", { name: user });
    case "theme": {
      const from = t(themeById(ev.from ?? "default").name);
      const to = t(themeById(ev.to ?? "default").name);
      return ev.by === me
        ? t("You changed the theme from {from} to {to}", { from, to })
        : t("{name} changed the theme from {from} to {to}", { name: who(ev.by), from, to });
    }
    default:
      return "";
  }
}

/**
 * One centred system message. Tapping an "added" / "joined" message offers Send history (to
 * whoever may send it, while that member's earlier history is still hidden).
 */
export function GroupEventBubble({
  ev,
  me,
  nameOf,
  onSendHistory,
}: {
  ev: FamilyEvent;
  me?: string;
  nameOf: (uid: string) => string;
  /** Present when the viewer may send history to ev.user. */
  onSendHistory?: () => void;
}) {
  const at = ev.at?.seconds ? ev.at.seconds * 1000 : null;
  const text = eventText(ev, me, nameOf);
  const body = (
    <>
      <span>{text}</span>
      {at && <span className="ml-1.5 whitespace-nowrap text-[10.5px] opacity-70">{fmtTime(at)}</span>}
      {onSendHistory && (
        <span className="mt-1 flex items-center justify-center gap-1 text-[12px] font-semibold text-[#0a8a5f] dark:text-[#34d399]">
          <History className="size-3.5" /> {t("Send history")}
        </span>
      )}
    </>
  );
  const cls =
    "max-w-[320px] rounded-lg bg-[#fff6d6] px-3 py-1.5 text-center text-[12.5px] leading-snug text-[#5c4d17] shadow-[0_1px_1px_rgb(0_0_0/0.06)] dark:bg-[#3a3320] dark:text-[#f1e3b0]";
  return (
    <div className="my-2.5 flex justify-center" data-event={ev.type}>
      {onSendHistory ? (
        <button type="button" onClick={onSendHistory} className={`${cls} transition-transform active:scale-[0.98]`}>
          {body}
        </button>
      ) : (
        <p className={cls}>{body}</p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- send history */

type Range = "14" | "30" | "all";

/** Send history to one person who joined later: last 14 days, last 30 days or everything. */
export function SendHistorySheet({
  open,
  onOpenChange,
  familyId,
  memberId,
  memberName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  familyId: string;
  memberId: string | null;
  memberName: string;
}) {
  const [range, setRange] = useState<Range>("14");
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const options: { key: Range; label: string; hint: string }[] = [
    { key: "14", label: t("Last 14 days"), hint: t("Expenses added in the last 14 days") },
    { key: "30", label: t("Last 30 days"), hint: t("Expenses added in the last 30 days") },
    { key: "all", label: t("All history"), hint: t("Every expense since the group started") },
  ];
  async function send() {
    if (!memberId) return;
    setSaving(true);
    try {
      const from = range === "all" ? "all" : new Date(Date.now() - Number(range) * 86_400_000);
      await netWrite(() => setMemberHistory(familyId, memberId, from));
      void qc.invalidateQueries({ queryKey: ["familyMembers", familyId] });
      toast.success(t("History sent to {name}", { name: memberName }));
      onOpenChange(false);
    } catch (err) {
      toast.error(friendlyError(err, t("Could not save. Check your internet and try again.")));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-w-[520px] rounded-t-[24px] border-0 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-6">
        <SheetHeader className="text-left">
          <SheetTitle className="text-[19px]">{t("Send history to {name}", { name: memberName })}</SheetTitle>
          <SheetDescription className="text-[13.5px] leading-relaxed">
            {t("{name} joined later, so the earlier expenses are hidden from them. Choose how much to share. Only {name} gets it.", { name: memberName })}
          </SheetDescription>
        </SheetHeader>
        <div role="radiogroup" aria-label={t("Send history")} className="mt-4 flex flex-col gap-2">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={range === o.key}
              onClick={() => setRange(o.key)}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition-colors ${
                range === o.key ? "bg-[#0a8a5f]/10 ring-[#0a8a5f]" : "bg-secondary/50 ring-transparent hover:bg-secondary"
              }`}
            >
              <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${range === o.key ? "border-[#0a8a5f] bg-[#0a8a5f]" : "border-muted-foreground/40"}`}>
                {range === o.key && <Check className="size-3 text-white" strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{o.label}</span>
                <span className="block text-[12.5px] text-muted-foreground">{o.hint}</span>
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={send}
          disabled={saving || !memberId}
          className="btn-pill btn-primary mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15.5px] font-semibold disabled:opacity-60"
        >
          <History className="size-5" /> {saving ? t("Sending…") : t("Send history")}
        </button>
      </SheetContent>
    </Sheet>
  );
}

/* ----------------------------------------------------------- group permissions */

/** WhatsApp "Group permissions". Admin only; members see nothing here. */
export function GroupPermissionsSheet({ open, onOpenChange, family }: { open: boolean; onOpenChange: (o: boolean) => void; family: Family }) {
  const [perms, setPerms] = useState<GroupPerms>(() => permsOf(family));
  const [saving, setSaving] = useState<keyof GroupPerms | null>(null);
  useEffect(() => {
    if (open) setPerms(permsOf(family));
  }, [open, family]);

  async function flip(key: keyof GroupPerms, value: boolean) {
    const prev = perms;
    const next = { ...perms, [key]: value };
    setPerms(next);
    setSaving(key);
    try {
      await netWrite(() => saveGroupPerms(family.id, next));
    } catch (err) {
      setPerms(prev);
      toast.error(friendlyError(err, t("Could not save. Check your internet and try again.")));
    } finally {
      setSaving(null);
    }
  }

  const members: { key: keyof GroupPerms; title: string; hint: string }[] = [
    { key: "editInfo", title: t("Edit group settings"), hint: t("Change the group name and photo") },
    { key: "sendExpenses", title: t("Add expenses"), hint: t("Like sending messages in the group") },
    { key: "addMembers", title: t("Add other members"), hint: t("Invite people by their email") },
    { key: "sendHistory", title: t("Send history"), hint: t("Share earlier expenses with people who join later") },
    { key: "inviteLink", title: t("Invite via link or QR code"), hint: t("Share the group's invite link and QR code") },
  ];
  const row = (key: keyof GroupPerms, title: string, hint: string) => (
    <label key={key} htmlFor={`perm-${key}`} className="flex cursor-pointer items-center gap-4 px-5 py-3.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-medium">{title}</span>
        <span className="block text-[13px] leading-snug text-muted-foreground">{hint}</span>
      </span>
      <Switch id={`perm-${key}`} checked={perms[key]} disabled={saving === key} onCheckedChange={(v) => void flip(key, v)} />
    </label>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto border-0 bg-[#f4f5f8] p-0 sm:max-w-[420px] dark:bg-[#111113] [&>button:first-child]:hidden">
        <SheetHeader className="sticky top-0 z-10 flex-row items-center gap-1 space-y-0 border-b border-black/[0.06] bg-white px-1.5 pt-[env(safe-area-inset-top)] text-left dark:border-white/[0.08] dark:bg-[#1c1c1e]">
          <SheetClose asChild>
            <button type="button" aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-black/[0.05] active:scale-95 dark:hover:bg-white/10">
              <ArrowLeft className="size-[22px]" />
            </button>
          </SheetClose>
          <SheetTitle className="flex h-[60px] items-center text-[18px] font-semibold">{t("Group permissions")}</SheetTitle>
          <SheetDescription className="sr-only">{t("Choose what members can do in this group")}</SheetDescription>
        </SheetHeader>
        <p className="px-5 pb-2 pt-5 text-[13px] font-medium text-muted-foreground">{t("Members can:")}</p>
        <div className="divide-y divide-black/[0.05] bg-white dark:divide-white/[0.06] dark:bg-[#1c1c1e]">{members.map((m) => row(m.key, m.title, m.hint))}</div>
        <p className="px-5 pb-2 pt-6 text-[13px] font-medium text-muted-foreground">{t("Admins can:")}</p>
        <div className="bg-white dark:bg-[#1c1c1e]">
          {row("approveMembers", t("Approve new members"), t("When turned on, the admin must approve anyone who joins with the invite link or QR code."))}
        </div>
        <p className="px-5 py-4 text-[12.5px] leading-snug text-muted-foreground">{t("The admin can always do everything.")}</p>
      </SheetContent>
    </Sheet>
  );
}

/* --------------------------------------------------------------- join requests */

/** Admin: people waiting to join (live). */
export function useJoinRequests(familyId: string, isAdmin: boolean): JoinRequest[] {
  const [list, setList] = useState<JoinRequest[]>([]);
  useEffect(() => {
    if (!isAdmin) {
      setList([]);
      return;
    }
    return subscribeJoinRequests(familyId, setList);
  }, [familyId, isAdmin]);
  return list;
}

export function JoinRequestsList({
  familyId,
  requests,
  nameOf,
  photoOf,
}: {
  familyId: string;
  requests: JoinRequest[];
  nameOf: (uid: string) => string;
  photoOf: (uid: string) => string | null | undefined;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!requests.length) return null;
  async function answer(uid: string, approve: boolean) {
    setBusy(uid);
    try {
      await answerJoinRequest(familyId, uid, approve);
      toast.success(approve ? t("{name} joined the group", { name: nameOf(uid) }) : t("Request declined"));
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="mt-2 bg-white pb-2 dark:bg-[#1c1c1e]" id="join-requests">
      <p className="flex items-center gap-1.5 px-5 pb-1 pt-4 text-[13px] font-medium text-amber-700 dark:text-amber-300">
        <Clock className="size-3.5" /> {t(requests.length === 1 ? "{n} person waiting for approval" : "{n} people waiting for approval", { n: requests.length })}
      </p>
      {requests.map((r) => (
        <div key={r.userId} className="flex items-center gap-3 px-5 py-3">
          <Avatar name={nameOf(r.userId)} photoURL={photoOf(r.userId) ?? undefined} size={44} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15.5px] font-medium">{nameOf(r.userId)}</span>
            <span className="block truncate text-[12.5px] text-muted-foreground">{r.via === "qr" ? t("Scanned the QR code") : t("Opened the invite link")}</span>
          </span>
          <button
            type="button"
            aria-label={t("Decline")}
            disabled={busy === r.userId}
            onClick={() => void answer(r.userId, false)}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground transition-transform active:scale-95 disabled:opacity-50"
          >
            <X className="size-5" />
          </button>
          <button
            type="button"
            disabled={busy === r.userId}
            onClick={() => void answer(r.userId, true)}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#0a8a5f] px-4 text-[14px] font-semibold text-white transition-transform active:scale-95 disabled:opacity-50"
          >
            <Check className="size-4" /> {t("Approve")}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Admin: the "people want to join" strip at the top of the chat. */
export function JoinRequestsBanner({ count, onOpen }: { count: number; onOpen: () => void }) {
  if (!count) return null;
  return (
    <div className="mb-3 flex justify-center">
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center gap-2 rounded-full bg-[#0a8a5f] px-4 py-2 text-[13.5px] font-semibold text-white shadow-[0_6px_16px_-8px_rgb(10_138_95/0.8)] transition-transform active:scale-[0.97]"
      >
        <UserPlus className="size-4" />
        {t(count === 1 ? "{n} person wants to join · Review" : "{n} people want to join · Review", { n: count })}
      </button>
    </div>
  );
}

/* -------------------------------------------------------- invite link / QR sheet */

export function InviteLinkSheet({
  open,
  onOpenChange,
  family,
  uid,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  family: Family;
  uid: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92vh] max-w-[520px] overflow-y-auto rounded-t-[24px] border-0 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-6">
        <SheetHeader className="text-left">
          <SheetTitle className="text-[19px]">{t("Invite to group via link")}</SheetTitle>
          <SheetDescription className="text-[13.5px] leading-relaxed">
            {permsOf(family).approveMembers
              ? t("Anyone with the link or QR code can ask to join. The admin approves each person.")
              : t("Anyone with the link or QR code can join this group. Reset the link to stop the old one.")}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4">
          <InviteLinkPanel familyId={family.id} familyName={family.familyName} uid={uid} isOwner={family.ownerId === uid} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------ exit and report */

export function ExitGroupDialog({
  open,
  onOpenChange,
  family,
  uid,
  nextAdminName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  family: Family;
  uid: string;
  /** Who becomes admin when the admin leaves (longest member), or null when you are alone. */
  nextAdminName: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isAdmin = family.ownerId === uid;
  const alone = family.memberIds.length <= 1;
  async function exit() {
    setBusy(true);
    try {
      await leaveFamily(family.id);
      toast.success(alone ? t("Group deleted") : t("You left {family}", { family: family.familyName }));
      void qc.invalidateQueries({ queryKey: ["families"] });
      onOpenChange(false);
      void navigate({ to: "/family-budget", replace: true });
    } catch {
      toast.error(t("Could not leave. Check your internet and try again."));
      setBusy(false);
    }
  }
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="rounded-[24px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Exit \"{family}\"?", { family: family.familyName })}</AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed">
            {alone
              ? t("You are the only member, so the group and its expenses will be deleted.")
              : isAdmin
                ? t("You are the admin. {name} will become the admin. The expenses you added stay in the group.", { name: nextAdminName || t("Another member") })
                : t("The expenses you added stay in the group. To come back, you need a new invite.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              void exit();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            <LogOut className="size-4" /> {busy ? t("Leaving…") : t("Exit group")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ReportGroupDialog({
  open,
  onOpenChange,
  family,
  onExit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  family: Family;
  /** Opens Exit group after reporting (when ticked). */
  onExit: () => void;
}) {
  const [reason, setReason] = useState<ReportReason>("spam");
  const [text, setText] = useState("");
  const [alsoExit, setAlsoExit] = useState(false);
  const [busy, setBusy] = useState(false);
  const reasons: { key: ReportReason; label: string }[] = [
    { key: "spam", label: t("Spam") },
    { key: "scam", label: t("Fraud or scam") },
    { key: "abuse", label: t("Abusive or harmful") },
    { key: "other", label: t("Something else") },
  ];
  async function send() {
    setBusy(true);
    try {
      await netWrite(() => reportFamily(family.id, family.familyName, reason, text));
      toast.success(t("Thanks. The DreamPocket team will look at this group."));
      onOpenChange(false);
      setText("");
      if (alsoExit) onExit();
    } catch (err) {
      toast.error(friendlyError(err, t("Could not send. Check your internet and try again.")));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="rounded-[24px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Report \"{family}\"?", { family: family.familyName })}</AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed">
            {t("The DreamPocket team gets the group name and your reason. No one in the group is told.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div role="radiogroup" aria-label={t("Reason")} className="grid grid-cols-2 gap-2">
          {reasons.map((r) => (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={reason === r.key}
              onClick={() => setReason(r.key)}
              className={`min-h-11 rounded-xl px-3 py-2 text-[14px] font-medium ring-1 transition-colors ${
                reason === r.key ? "bg-destructive/10 text-destructive ring-destructive" : "bg-secondary/60 ring-transparent"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Textarea
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Tell us more (optional)")}
          className="min-h-[80px] text-[16px]"
        />
        <label className="flex items-center gap-3 text-[14.5px]">
          <Switch checked={alsoExit} onCheckedChange={setAlsoExit} /> {t("Exit the group too")}
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              void send();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            <ThumbsDown className="size-4" /> {busy ? t("Sending…") : t("Report")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** "Admin" badge (WhatsApp "Group admin"). */
export function AdminBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#0a8a5f]/10 px-2 py-0.5 text-[11.5px] font-medium text-[#0a8a5f] dark:text-[#34d399]">
      <ShieldCheck className="size-3" /> {t("Admin")}
    </span>
  );
}

/** Only-admins notice in place of the Add button when members may not add expenses. */
export function OnlyAdminsNote() {
  return (
    <p className="flex h-[56px] items-center justify-center rounded-full bg-white/80 px-4 text-center text-[13.5px] text-muted-foreground ring-1 ring-black/[0.05] dark:bg-white/[0.06] dark:ring-white/10">
      {tRich("Only <b>admins</b> can add expenses in this group", { b: (c) => <span className="mx-1 font-semibold text-foreground">{c}</span> })}
    </p>
  );
}
