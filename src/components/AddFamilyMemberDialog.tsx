import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Search, CheckCircle2, User, Link2, Copy, RefreshCw, Share2, QrCode } from "lucide-react";
import { toast } from "sonner";

import { findUserByEmail, createFamilyInvitation, fetchFamilyById, getOrCreateInviteLink, resetInviteLink, inviteLinkUrl, type PublicProfile } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { canDo } from "@/lib/group-perms";
import { friendlyError } from "@/lib/net-errors";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/AppShell";

/**
 * Add member: people are found only by their exact email (checked on the server; nobody can list
 * all users), or invited with the group's link / QR code.
 */
export function AddFamilyMemberDialog({ familyId, customTrigger }: { familyId: string, customTrigger?: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<PublicProfile | null | undefined>(undefined);
  const [searching, setSearching] = useState(false);
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data: family } = useQuery({
    queryKey: ["family", familyId],
    queryFn: () => fetchFamilyById(familyId),
    enabled: !!familyId,
  });

  const memberIds = new Set(family?.memberIds ?? []);
  const pendingMemberIds = new Set((family?.pendingMemberIds as string[]) || []);
  const mayInvite = canDo(family, user?.uid, "addMembers");
  const mayLink = canDo(family, user?.uid, "inviteLink");

  async function find(e?: React.FormEvent) {
    e?.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      toast.error(t("Enter a full email address, like name@gmail.com"));
      return;
    }
    setSearching(true);
    try {
      setResult(await findUserByEmail(value));
    } catch (err: any) {
      toast.error(err?.message === "too many" ? t("Too many searches today. Try again tomorrow, or share the invite link.") : friendlyError(err, t("Could not search. Check your internet and try again.")));
    } finally {
      setSearching(false);
    }
  }

  const addMutation = useMutation({
    mutationFn: async (userId: string) => {
      if (!user) throw new Error(t("Not authenticated"));
      const fam = await fetchFamilyById(familyId);
      if (!fam) throw new Error(t("Family not found"));
      await createFamilyInvitation(familyId, fam.familyName, userId, user.uid);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family", familyId] });
      toast.success(t("Invitation sent successfully!"));
      setIsOpen(false);
      setEmail("");
      setResult(undefined);
    },
    onError: (err: any) => {
      console.error("Failed to add member:", err);
      toast.error(err?.code === "permission-denied" ? t("Only admins can add members to this group.") : friendlyError(err, t("Failed to add member")));
    },
  });

  const found = result;
  const foundState = !found ? null : memberIds.has(found.uid) ? "member" : pendingMemberIds.has(found.uid) ? "pending" : "new";

  return (
    <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) { setResult(undefined); setEmail(""); } }}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button variant="outline" size="sm" className="btn-pill btn-secondary h-10 rounded-full border-0 bg-secondary px-4 text-[14px] font-medium text-primary shadow-none hover:border-0 hover:bg-secondary/80 hover:text-primary">
            <UserPlus className="size-4" /> {t("Add Member")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto rounded-[1.75rem] border-0 p-5 sm:max-w-[425px] sm:p-6 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:max-w-[560px] md:gap-7 md:rounded-[28px] md:p-10">
        <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">{t("Add Family Member")}</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed md:text-[15px]">
            {t("Share the invite link or QR code, or invite someone by their email.")}
          </DialogDescription>
        </DialogHeader>
        {user && family && mayLink && <InviteLinkPanel familyId={familyId} familyName={family.familyName} uid={user.uid} isOwner={family.ownerId === user.uid} />}

        {mayInvite ? (
          <form onSubmit={find} className="space-y-3">
            <p className="px-1 text-[13px] font-medium text-muted-foreground">{t("Or invite someone already on DreamPocket")}</p>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  placeholder={t("Their email address")}
                  aria-label={t("Their email address")}
                  className="h-11 rounded-xl border-0 bg-secondary/80 pl-10 text-[16px] shadow-none hover:border-0 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setResult(undefined); }}
                />
              </div>
              <Button type="submit" disabled={searching || !email.trim()} className="btn-pill h-11 shrink-0 rounded-full px-5 text-[14px] font-semibold">
                {searching ? t("Searching...") : t("Find")}
              </Button>
            </div>
            <p className="px-1 text-[12px] leading-snug text-muted-foreground">{t("For privacy, only an exact email finds a person.")}</p>

            {result === null && (
              <p className="flex flex-col items-center gap-2 rounded-2xl bg-secondary/50 px-4 py-5 text-center text-[14px] text-muted-foreground">
                <User className="size-5 opacity-60" />
                {t("No DreamPocket account uses this email. Send them the invite link instead.")}
              </p>
            )}
            {found && (
              <div className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl bg-secondary/50 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={found.username || email} photoURL={found.photoURL ?? undefined} size={40} />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium tracking-tight">{found.username || t("User")}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{email.trim()}</p>
                  </div>
                </div>
                {foundState === "member" ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[#0a8a5f]"><CheckCircle2 className="size-4" /> {t("In this group")}</span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="btn-pill h-8 shrink-0 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground shadow-none hover:bg-primary/90 disabled:bg-secondary disabled:text-muted-foreground disabled:opacity-100"
                    onClick={() => addMutation.mutate(found.uid)}
                    disabled={addMutation.isPending || foundState === "pending"}
                  >
                    {foundState === "pending" ? t("Pending") : addMutation.isPending ? t("Inviting...") : t("Invite")}
                  </Button>
                )}
              </div>
            )}
          </form>
        ) : (
          <p className="rounded-2xl bg-secondary/50 px-4 py-4 text-center text-[14px] text-muted-foreground">{t("Only admins can add members to this group.")}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** WhatsApp-style group link + QR code: share it anywhere; whoever opens it can join this group. */
export function InviteLinkPanel({ familyId, familyName, uid, isOwner }: { familyId: string; familyName: string; uid: string; isOwner: boolean }) {
  const queryClient = useQueryClient();
  const { data: code, isLoading, isError } = useQuery({
    queryKey: ["inviteLink", familyId],
    queryFn: () => getOrCreateInviteLink(familyId, uid),
    staleTime: 5 * 60 * 1000,
  });
  const reset = useMutation({
    mutationFn: () => resetInviteLink(familyId, uid),
    onSuccess: (next) => {
      queryClient.setQueryData(["inviteLink", familyId], next);
      toast.success(t("New link made. The old link no longer works."));
    },
    onError: (err) => toast.error(friendlyError(err, t("Could not reset the link"))),
  });
  const url = code ? inviteLinkUrl(code) : "";
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!qrOpen || !code) return;
    let live = true;
    // The QR opens the same link with ?via=qr, so the chat can say "joined using the QR code".
    import("qrcode")
      .then((m) => m.toDataURL(`${url}?via=qr`, { width: 480, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b1410", light: "#ffffff" } }))
      .then((d) => live && setQr(d))
      .catch(() => live && setQr(""));
    return () => {
      live = false;
    };
  }, [qrOpen, code, url]);
  const message = t("Join our \"{family}\" family budget on DreamPocket: {url}", { family: familyName, url });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("Link copied"));
    } catch {
      toast.error(t("Could not copy. Press and hold the link to copy it."));
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: t("DreamPocket family invite"), text: message, url });
        return;
      } catch {
        /* closed the share sheet */
        return;
      }
    }
    void copy();
  }

  return (
    <div className="rounded-[20px] bg-secondary/60 p-4 dark:bg-white/[0.05]">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#0a8a5f] text-white">
          <Link2 className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold tracking-tight">{t("Invite with a link")}</p>
          <p className="truncate text-[12.5px] text-muted-foreground">{isLoading ? t("Making your link…") : isError ? t("Could not make the link") : url.replace(/^https?:\/\//, "")}</p>
        </div>
      </div>
      <p className="mt-2.5 text-[12.5px] leading-snug text-muted-foreground">{t("One link for everyone: anyone you send it to can join, until you reset it.")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={code ? `https://wa.me/?text=${encodeURIComponent(message)}` : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!code}
          className="flex h-11 items-center justify-center gap-2 rounded-full bg-[#25d366] text-[14px] font-semibold text-[#0b1410] transition-[scale] active:scale-[0.98] aria-disabled:pointer-events-none aria-disabled:opacity-50"
        >
          <WhatsAppIcon /> WhatsApp
        </a>
        <button
          type="button"
          onClick={share}
          disabled={!code}
          className="flex h-11 items-center justify-center gap-2 rounded-full bg-background text-[14px] font-medium transition-[scale] active:scale-[0.98] disabled:opacity-50 dark:bg-white/10"
        >
          <Share2 className="size-4" /> {t("Share")}
        </button>
      </div>
      {qrOpen && (
        <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
          {qr ? (
            <img src={qr} alt={t("QR code to join {family}", { family: familyName })} className="size-[220px]" />
          ) : (
            <div className="grid size-[220px] place-items-center text-[13px] text-[#5b6168]">{t("Making your link…")}</div>
          )}
          <p className="text-center text-[12.5px] leading-snug text-[#5b6168]">{t("Scan with the phone camera to join {family}", { family: familyName })}</p>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
        <button type="button" onClick={copy} disabled={!code} className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-primary disabled:opacity-50">
          <Copy className="size-[15px]" /> {t("Copy link")}
        </button>
        <button
          type="button"
          onClick={() => setQrOpen((o) => !o)}
          disabled={!code}
          aria-expanded={qrOpen}
          className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-primary disabled:opacity-50"
        >
          <QrCode className="size-[15px]" /> {qrOpen ? t("Hide QR code") : t("QR code")}
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => reset.mutate()}
            disabled={!code || reset.isPending}
            className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-muted-foreground disabled:opacity-50"
          >
            <RefreshCw className={`size-[14px] ${reset.isPending ? "animate-spin" : ""}`} /> {t("Reset link")}
          </button>
        )}
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5 5.1-1.3A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .8.8-2.95-.2-.3a8.2 8.2 0 1 1 6.9 3.78Zm4.5-6.1c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.12-.17.25-.64.8-.78.96-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.42-.06-.13-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.74 2.74 0 0 0-.85 2.04 4.76 4.76 0 0 0 1 2.53 10.9 10.9 0 0 0 4.17 3.68c1.55.67 2.16.73 2.94.61.47-.07 1.46-.6 1.66-1.17.21-.58.21-1.07.15-1.17-.06-.1-.22-.17-.47-.29Z" />
    </svg>
  );
}
