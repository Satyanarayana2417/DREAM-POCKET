import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ExternalLink, Mail, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { FullPageLoader } from "@/components/Loader";
import { InviteActions, KIND_STYLE, PAGE_FONT, dateOf, kindOf, shownText } from "@/components/notifications/shared";
import { useAuth } from "@/lib/auth";
import { formatDate, t } from "@/lib/i18n";
import {
  markNotificationAsRead,
  markNotificationAsUnread,
  moveToBin,
  restoreFromBin,
  subscribeToNotification,
  type AppNotification,
} from "@/lib/notificationHistory";

/**
 * One notification, opened from the list: the whole message, its picture, numbers and links.
 * Another page opens only from the action button. (A tap on the phone's own notification still
 * goes straight to that page: src/sw.ts.)
 */
export const Route = createFileRoute("/notifications_/$id")({ component: NotificationPage });

function NotificationPage() {
  const { id } = Route.useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const [n, setN] = useState<AppNotification | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const markedRead = useRef("");

  useEffect(() => {
    if (loading) return;
    if (!user) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    return subscribeToNotification(user.uid, id, setN, () => setFailed(true));
  }, [user, loading, id, navigate]);

  // Opening it is reading it (once, so "Mark unread" below is not undone).
  useEffect(() => {
    if (!user || !n || n.read || markedRead.current === n.id) return;
    markedRead.current = n.id;
    void markNotificationAsRead(user.uid, n.id).catch(() => {});
  }, [user, n]);

  const back = () => {
    if (router.history.canGoBack()) router.history.back();
    else void navigate({ to: "/notifications", replace: true });
  };

  if (loading || (user && n === undefined && !failed)) return <FullPageLoader label={t("Loading notifications...")} />;
  if (!user) return null;
  const uid = user.uid;

  async function remove() {
    if (!n) return;
    const item = n;
    try {
      await moveToBin(uid, [item]);
      back();
      toast(t("Moved to Recycle Bin"), {
        action: {
          label: t("Undo"),
          onClick: () =>
            void restoreFromBin(uid, [{ ...item, deletedAt: new Date().toISOString() }]).catch(() => toast.error(t("Could not restore"))),
        },
      });
    } catch {
      toast.error(t("Could not delete. Try again."));
    }
  }

  async function markUnread() {
    if (!n) return;
    try {
      await markNotificationAsUnread(uid, n.id);
      back();
    } catch {
      toast.error(t("Could not update. Try again."));
    }
  }

  const iconBtn = "grid size-10 place-items-center rounded-full transition-[background-color,scale] duration-200 hover:bg-black/[0.05] active:scale-90 dark:hover:bg-white/10";
  return (
    <AppShell>
      <div className={`mx-auto max-w-[640px] pb-10 ${PAGE_FONT}`}>
        <header className="sticky top-0 z-30 -mx-4 flex h-[60px] items-center gap-1 bg-background/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl [box-sizing:content-box]">
          <button type="button" onClick={back} aria-label={t("Back to Notifications")} className="me-auto flex h-10 min-w-0 items-center gap-0.5 rounded-full pe-3 ps-1 text-[16px] font-medium active:opacity-60">
            <ChevronLeft className="size-6 shrink-0 rtl:rotate-180" />
            <span className="truncate">{t("Notifications")}</span>
          </button>
          {n && (
            <>
              <button type="button" onClick={markUnread} aria-label={t("Mark unread")} title={t("Mark unread")} className={iconBtn}>
                <Mail className="size-[20px]" strokeWidth={1.9} />
              </button>
              <button type="button" onClick={remove} aria-label={t("Delete")} title={t("Delete")} className={`${iconBtn} text-[#e5484d]`}>
                <Trash2 className="size-[20px]" strokeWidth={1.9} />
              </button>
            </>
          )}
        </header>

        {n ? (
          <Article uid={uid} n={n} onOpen={(href) => void navigate({ href })} />
        ) : (
          <div className="fade-in px-4 pt-20 text-center">
            <h1 className="text-[21px] font-semibold tracking-tight">{t("This notification is no longer here")}</h1>
            <p className="mx-auto mt-2 max-w-[34ch] text-[15px] leading-relaxed text-muted-foreground">
              {failed ? t("Could not load your data. Check your internet and try again.") : t("It may have been deleted. Look in the Recycle Bin to restore it.")}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={back}
          className="mx-auto mt-8 flex h-12 items-center gap-1 rounded-full px-5 text-[15px] font-semibold text-[#5b5f6b] hover:bg-black/[0.04] active:scale-[0.98] dark:text-white/65 dark:hover:bg-white/[0.06]"
        >
          <ChevronLeft className="size-5 rtl:rotate-180" /> {t("Back to Notifications")}
        </button>
      </div>
    </AppShell>
  );
}

const isWebLink = (u: unknown): u is string => typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u);
const isAppPath = (u: unknown): u is string => typeof u === "string" && /^\/(?!\/)/.test(u);

/** The action button's words when the notification doesn't bring its own. */
function actionName(route: string): string {
  if (route.startsWith("/reports")) return t("Open Reports");
  if (route.startsWith("/budget")) return t("Open Budget");
  if (route.startsWith("/expenses")) return t("Open Expenses");
  if (route.startsWith("/add-expense")) return t("Add Expense");
  if (route.startsWith("/family-budget/")) return t("Open group");
  if (route.startsWith("/whats-new")) return t("See what's new");
  return t("Open");
}

function Article({ uid, n, onOpen }: { uid: string; n: AppNotification; onOpen: (href: string) => void }) {
  const style = KIND_STYLE[kindOf(n)];
  const Icon = style.icon;
  const text = shownText(n);
  const d = dateOf(n);
  const invite = n.data?.kind === "family-invite" && n.data?.invitationId;
  const image = isAppPath(n.imageUrl) || isWebLink(n.imageUrl) ? n.imageUrl : null;
  const [imageOk, setImageOk] = useState(true);
  const route = isAppPath(n.route) && n.route !== "/" && !n.route.startsWith("/notifications") && !invite ? n.route : null;
  const website = !route && isWebLink(n.actionUrl) ? n.actionUrl : null;
  const figures = Array.isArray(n.figures) ? n.figures.filter((f) => f?.label && f?.value) : [];
  const links = Array.isArray(n.links) ? n.links.filter((l) => isWebLink(l?.url)) : [];
  const action =
    "mt-8 flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#1f2330] px-6 text-[16px] font-semibold text-white transition-[scale] duration-200 active:scale-[0.98] dark:bg-white dark:text-[#14151a]";

  return (
    <article className="px-1 pt-3">
      <div className="flex items-center gap-2.5">
        <span className={`grid size-9 shrink-0 place-items-center rounded-[11px] ${style.tile}`}>
          <Icon className={`size-[18px] ${style.color}`} strokeWidth={2.1} />
        </span>
        <div className="min-w-0 text-[13.5px] leading-tight">
          <p className="font-semibold text-[#14151a] dark:text-white">{t(style.label)}</p>
          {d.getTime() > 0 && (
            <time dateTime={d.toISOString()} className="num mt-0.5 block text-[#6b6f7b] dark:text-white/55">
              {formatDate(d, { weekday: "long", day: "numeric", month: "short", year: "numeric" })}, {formatDate(d, { hour: "numeric", minute: "2-digit" })}
            </time>
          )}
        </div>
      </div>

      <h1 className="mt-5 text-pretty break-words text-[26px] font-semibold leading-[1.22] tracking-[-0.02em] text-[#14151a] dark:text-white">{text.title}</h1>

      {image && imageOk && (
        <img src={image} alt="" onError={() => setImageOk(false)} className="mt-5 aspect-[2/1] w-full rounded-[22px] bg-black/[0.04] object-cover dark:bg-white/[0.06]" />
      )}

      {figures.length > 0 && (
        <dl className="mt-5 divide-y divide-black/[0.07] border-y border-black/[0.07] dark:divide-white/10 dark:border-white/10">
          {figures.map((f, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[15px] text-[#5b5f6b] dark:text-white/60">{f.label}</dt>
              <dd className={`num text-[17px] font-semibold tracking-tight ${f.tone === "good" ? "text-[#0a8a5f] dark:text-[#34d399]" : f.tone === "bad" ? "text-[#d13438] dark:text-[#ff7a7d]" : "text-[#14151a] dark:text-white"}`}>
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {/* The short body can hold another member's words (name, expense title): plain text, never links. */}
      {n.fullMessage ? (
        <RichText text={n.fullMessage} />
      ) : (
        <p className="mt-5 whitespace-pre-wrap break-words text-[16.5px] leading-[1.65] text-[#2b2e36] dark:text-white/85">{text.body}</p>
      )}

      {links.length > 0 && (
        <ul className="mt-6 space-y-1">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 break-all text-[15.5px] font-medium text-[#2563eb] dark:text-[#7aa7ff]">
                <ExternalLink className="size-[17px] shrink-0" /> {l.label || l.url}
              </a>
            </li>
          ))}
        </ul>
      )}

      {invite && <InviteActions uid={uid} data={n.data} onJoined={(familyId) => onOpen(`/family-budget/${familyId}`)} />}
      {route && (
        <button type="button" onClick={() => onOpen(route)} className={action}>
          {n.actionLabel || actionName(route)} <ArrowRight className="size-[18px] rtl:rotate-180" />
        </button>
      )}
      {website && (
        <a href={website} target="_blank" rel="noopener noreferrer" className={action}>
          {n.actionLabel || t("Open")} <ExternalLink className="size-[18px]" />
        </a>
      )}
    </article>
  );
}

/** Paragraphs, "## " headings, "- " bullets, **bold** and https links. Built as React text, never HTML. */
function RichText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) {
      out.push(
        <ul key={out.length} className="mt-2.5 space-y-2 ps-5">
          {bullets.map((b, i) => (
            <li key={i} className="list-disc ps-1 marker:text-[#9a9eab]">{inline(b)}</li>
          ))}
        </ul>,
      );
    }
    bullets = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const bullet = /^[-•*]\s+(.+)$/.exec(line);
    if (bullet) {
      bullets.push(bullet[1]!);
      continue;
    }
    flush();
    if (!line) continue;
    if (line.startsWith("## ")) out.push(<h2 key={out.length} className="mt-7 text-[18px] font-semibold tracking-[-0.01em] text-[#14151a] dark:text-white">{line.slice(3)}</h2>);
    else out.push(<p key={out.length} className="mt-4">{inline(line)}</p>);
  }
  flush();
  return <div className="mt-1 break-words text-[16.5px] leading-[1.65] text-[#2b2e36] dark:text-white/85">{out}</div>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|https:\/\/[^\s)]+[^\s).,;:!?])/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i} className="font-semibold text-[#14151a] dark:text-white">{part.slice(2, -2)}</strong>
    ) : isWebLink(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-[#2563eb] underline underline-offset-2 dark:text-[#7aa7ff]">{part}</a>
    ) : (
      part
    ),
  );
}
