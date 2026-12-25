/**
 * Share a whole group chat on WhatsApp (header share icon): every expense the viewer can see,
 * all months, oldest first, with who added it, the amount, category and note, plus each month's
 * total, the grand total and the Travel Tracker payments. Opens WhatsApp directly (wa.me);
 * a chat too long for a link goes out as a .txt file through the share sheet instead.
 */
import type { FamilyExpense } from "@/lib/expense-utils";
import { formatINR } from "@/lib/expense-utils";
import { dateLocale, t } from "@/lib/i18n";
import { weekLabel, type TravelWeekDoc } from "@/lib/travel";

/** Longest wa.me link we open (URL-encoded text). Longer chats go as a file. */
const MAX_LINK = 60_000;

export function buildChatShareText({
  groupName,
  expenses,
  nameOf,
  travelWeeks,
}: {
  groupName: string;
  expenses: FamilyExpense[];
  nameOf: (uid: string) => string;
  travelWeeks?: Record<string, TravelWeekDoc>;
}): string {
  const loc = dateLocale();
  const list = [...expenses].sort((a, b) =>
    a.date === b.date
      ? (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0)
      : a.date < b.date
        ? -1
        : 1,
  );
  const total = list.reduce((s, e) => s + Number(e.amount || 0), 0);
  const day = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(loc, { day: "2-digit", month: "short" });
  const monthName = (key: string) =>
    new Date(`${key}-01T00:00:00`).toLocaleDateString(loc, { month: "long", year: "numeric" });

  const out: string[] = [`*${groupName}*`, t("Group chat · DreamPocket")];
  if (list.length) {
    out.push(
      `${day(list[0]!.date)} ${new Date(`${list[0]!.date}T00:00:00`).getFullYear()} – ${day(list[list.length - 1]!.date)} ${new Date(`${list[list.length - 1]!.date}T00:00:00`).getFullYear()}`,
      t(list.length === 1 ? "Total {amount} · {n} expense" : "Total {amount} · {n} expenses", {
        amount: formatINR(total),
        n: list.length,
      }),
    );
  } else {
    out.push(t("No expenses yet."));
  }

  let month = "";
  for (const e of list) {
    const key = e.date.slice(0, 7);
    if (key !== month) {
      month = key;
      const sum = list
        .filter((x) => x.date.startsWith(key))
        .reduce((s, x) => s + Number(x.amount || 0), 0);
      out.push("", `*${monthName(key)}* · ${formatINR(sum)}`);
    }
    const what = [e.title, e.description]
      .map((s) => (s ?? "").trim())
      .filter(Boolean)
      .join(" – ");
    const bits = [
      `${day(e.date)} · ${nameOf(e.addedBy)}: ${formatINR(Number(e.amount || 0))}`,
      t(e.category),
    ];
    if (e.travel) bits.push(t("Travel"));
    if (what) bits.push(what);
    out.push(bits.join(" · "));
  }

  const payments = Object.entries(travelWeeks ?? {})
    .flatMap(([weekId, w]) => (w.payments ?? []).map((p) => ({ weekId, ...p })))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  if (payments.length) {
    out.push("", `*${t("Travel payments")}*`);
    for (const p of payments) {
      out.push(
        t("Week of {week}: {amount} paid by {name}", {
          week: weekLabel(p.weekId, loc),
          amount: formatINR(p.amount),
          name: nameOf(p.by),
        }),
      );
    }
  }
  return out.join("\n");
}

/** The header share icon: a ready message with a link that opens this group chat in the app. */
export function shareChatLink(familyId: string, groupName: string) {
  const link = `${window.location.origin}/family-budget/${familyId}`;
  const text = t("Hi! Open our \"{group}\" group chat on Dream Pocket to see and add our expenses: {link}", { group: groupName, link });
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}

/** Opens WhatsApp with the chat filled in (or the share sheet with a .txt file when it is too long). */
export async function shareChatOnWhatsApp(text: string, groupName: string): Promise<void> {
  const link = `https://wa.me/?text=${encodeURIComponent(text)}`;
  if (link.length <= MAX_LINK) {
    window.open(link, "_blank", "noopener");
    return;
  }
  const safe = groupName.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "chat";
  const file = new File([text], `${safe}.txt`, { type: "text/plain" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: groupName });
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
