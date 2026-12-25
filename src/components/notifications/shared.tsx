import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Bell, CheckCircle2, Lightbulb, PiggyBank, Sparkles, TrendingUp, Trophy, Users, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { BackButton } from "@/components/BackButton";
import { acceptInvitation, rejectInvitation, fetchInvitationStatus } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { friendlyError, netWrite } from "@/lib/net-errors";
import type { AppNotification } from "@/lib/notificationHistory";

/** Shared by the notifications list, the Recycle Bin and the notification's own page. */

/** Professional UI face for this page (Inter is loaded in index.html). */
export const PAGE_FONT = "font-[Inter,ui-sans-serif,system-ui,sans-serif] [&_h1]:font-[Inter,ui-sans-serif,system-ui,sans-serif] [&_h2]:font-[Inter,ui-sans-serif,system-ui,sans-serif]";

type Insight = "saving" | "spending" | "achievement" | "monthly" | "budget";
export type Kind = "tip" | "budget" | "report" | "insight" | "family" | "expense" | "income" | "general" | "saving" | "spending" | "achievement";

/** Set by the server on insights (api/cron/notify.ts, data.insight). */
const INSIGHT_KIND: Record<string, Kind> = {
  saving: "saving",
  spending: "spending",
  achievement: "achievement",
  monthly: "report",
  budget: "budget",
} satisfies Record<Insight, Kind>;

/** Derives a display kind from the stored notification (type + payload + text). Read-only: data is never changed. */
export function kindOf(n: AppNotification): Kind {
  const insight = INSIGHT_KIND[String(n.data?.insight ?? "")];
  if (insight) return insight;
  const hint = String(n.data?.category ?? n.data?.kind ?? n.data?.type ?? "").toLowerCase();
  const text = `${n.title} ${n.body}`.toLowerCase();
  if (n.type === "family" || hint === "family" || /\bfamily\b/.test(text)) return "family";
  if (hint === "tip" || /\btip\b/.test(text)) return "tip";
  if (hint === "report" || hint === "summary" || /report|summary/.test(text)) return "report";
  if (hint === "insight" || /insight|lower than|higher than|compared/.test(text)) return "insight";
  if (hint === "budget" || /budget/.test(text)) return "budget";
  if (n.type === "expense") return "expense";
  if (n.type === "income") return "income";
  return "general";
}

export const isInsight = (k: Kind) => k === "tip" || k === "report" || k === "insight" || k === "saving" || k === "spending" || k === "achievement";

export const KIND_STYLE: Record<Kind, { icon: typeof Bell; tile: string; color: string; label: string }> = {
  tip: { icon: Sparkles, tile: "bg-[#f1ebff] dark:bg-[#7c3aed]/20", color: "text-[#7c3aed]", label: tk("Money tip") },
  insight: { icon: Lightbulb, tile: "bg-[#f1ebff] dark:bg-[#7c3aed]/20", color: "text-[#7c3aed]", label: tk("Insight") },
  report: { icon: BarChart3, tile: "bg-[#e8f0ff] dark:bg-[#2563eb]/20", color: "text-[#2563eb]", label: tk("Report") },
  budget: { icon: Wallet, tile: "bg-[#e4f7ec] dark:bg-[#16a34a]/20", color: "text-[#16a34a]", label: tk("Budget") },
  family: { icon: Users, tile: "bg-[#fff1e3] dark:bg-[#f97316]/20", color: "text-[#f97316]", label: tk("Family") },
  expense: { icon: TrendingUp, tile: "bg-[#ffecec] dark:bg-[#ff3b30]/20", color: "text-[#ff3b30]", label: tk("Expense") },
  income: { icon: TrendingUp, tile: "bg-[#e4f7ec] dark:bg-[#16a34a]/20", color: "text-[#16a34a]", label: tk("Income") },
  general: { icon: Bell, tile: "bg-[#eef0f5] dark:bg-white/10", color: "text-[#5b5f6b] dark:text-white/70", label: tk("Announcement") },
  saving: { icon: PiggyBank, tile: "bg-[#e4f7ec] dark:bg-[#16a34a]/20", color: "text-[#16a34a]", label: tk("Saving insight") },
  spending: { icon: TrendingUp, tile: "bg-[#fff1e3] dark:bg-[#f97316]/20", color: "text-[#ea6a0c]", label: tk("Spending alert") },
  achievement: { icon: Trophy, tile: "bg-[#fff6d9] dark:bg-[#eab308]/20", color: "text-[#b98900] dark:text-[#facc15]", label: tk("Achievement") },
};

/**
 * Title and body to show. Stored text stays as written (English from the server or other users),
 * except notifications that carry the values in `data`: those are drawn in the app language.
 */
export function shownText(n: AppNotification): { title: string; body: string } {
  const d = n.data;
  if (d?.kind === "family-invite" && d.inviterName && d.familyName) {
    return {
      title: t("Family invitation"),
      body: t("{inviter} invited you to join the {family} family.", { inviter: String(d.inviterName), family: String(d.familyName) }),
    };
  }
  return { title: n.title, body: n.body };
}

export function dateOf(n: AppNotification) {
  const d = new Date(n.createdAt);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

/** Sticky top bar: back button, page title (regular weight), one action on the right. */
export function PageHeader({ title, fallback, right }: { title: string; fallback: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-1 flex h-[60px] items-center gap-1 bg-background/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl [box-sizing:content-box] md:static md:mx-0 md:h-14 md:bg-transparent md:px-0 md:pt-0 md:backdrop-blur-none">
      <BackButton fallback={fallback} className="size-10 shrink-0 hover:bg-black/[0.05] dark:hover:bg-white/10" iconClassName="size-[22px]" />
      <h1 className="min-w-0 flex-1 truncate pl-1 text-[22px] font-medium tracking-[-0.015em] text-[#14151a] dark:text-white md:text-[28px]">
        {title}
      </h1>
      {right}
    </header>
  );
}

/** Accept / Decline inside a family-invite notification (checks the invitation's live status). */
export function InviteActions({ uid, data, onJoined }: { uid: string; data: any; onJoined: (familyId: string) => void }) {
  const [status, setStatus] = useState<"loading" | "pending" | "accepted" | "declined" | "gone">("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetchInvitationStatus(String(data.invitationId))
      .then((s) => live && setStatus(s ?? "gone"))
      .catch(() => live && setStatus("gone"));
    return () => {
      live = false;
    };
  }, [data.invitationId]);

  async function answer(accept: boolean) {
    setBusy(true);
    try {
      if (accept) {
        await netWrite(() => acceptInvitation(String(data.familyId), uid, String(data.invitationId)));
        toast.success(data.familyName ? t("You joined {family}", { family: String(data.familyName) }) : t("You joined the family"));
        onJoined(String(data.familyId));
      } else {
        await netWrite(() => rejectInvitation(String(data.familyId), uid, String(data.invitationId)));
        setStatus("declined");
        toast(t("Invitation declined"));
      }
    } catch (err) {
      toast.error(friendlyError(err, t("Could not update the invitation. Try again.")));
    } finally {
      setBusy(false);
    }
  }

  if (status === "loading") return <div className="mt-5 h-12 animate-pulse rounded-full bg-[#eceef3] dark:bg-white/10" />;
  if (status !== "pending") {
    return (
      <p className="mt-5 rounded-2xl bg-[#eceef3] px-4 py-3 text-[14px] text-[#3f434d] dark:bg-white/10 dark:text-white/75">
        {status === "accepted"
          ? t("You accepted this invitation.")
          : status === "declined"
            ? t("You declined this invitation.")
            : t("This invitation is no longer available.")}
      </p>
    );
  }
  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(true)}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white transition-[scale] active:scale-[0.98] disabled:opacity-60"
      >
        <CheckCircle2 className="size-[18px]" /> {busy ? t("Joining…") : t("Accept")}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(false)}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#eceef3] text-[15px] font-medium text-[#1f2330] transition-[scale] active:scale-[0.98] disabled:opacity-60 dark:bg-white/10 dark:text-white"
      >
        <X className="size-[18px]" /> {t("Decline")}
      </button>
    </div>
  );
}
