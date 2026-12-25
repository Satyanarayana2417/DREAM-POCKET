/**
 * Monthly income as a list of entries ("I got 50,000, then 10,000 more on the 10th").
 * Everything stays on the one monthlyIncome doc: `amount` is always the sum of `entries`, so Home,
 * Dream AI and the server notes keep reading `amount` exactly as before. No imports: tested in Node.
 */
export type IncomeEntry = {
  id: string;
  amount: number;
  /** "Salary", "Business", … or "" when not chosen. */
  source: string;
  note: string;
  /** The day the money came in, yyyy-MM-dd, always inside the month. */
  date: string;
  /** When it was typed in (ISO), orders entries of the same day. */
  at: string;
  /** Set when the amount was corrected later. */
  was?: number;
  editedAt?: string;
};

type IncomeDoc = { month: string; amount: number; entries?: IncomeEntry[]; createdAt?: unknown; updatedAt?: unknown };

/** Entry made from a total that has no entry of its own (saved before 2.11.0, or by an older app version). */
export const OLD_TOTAL_ID = "old-total";
export const isOldTotal = (id: string) => id.startsWith(OLD_TOTAL_ID);

const round = (n: number) => Math.round(n * 100) / 100;
export const incomeTotal = (list: { amount: number }[]) => round(list.reduce((s, e) => s + e.amount, 0));

function toDate(v: unknown): Date | null {
  const ts = v as { toDate?: () => Date } | null | undefined;
  return ts && typeof ts.toDate === "function" ? ts.toDate() : null;
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A saved day, or the 1st when that day is outside the month. */
const dayIn = (month: string, d: Date | null) => (d && iso(d).startsWith(month) ? iso(d) : `${month}-01`);

/** The month's entries. A total without entries, or a total that no longer matches them, is shown as its own entry. */
export function incomeEntries(doc: IncomeDoc | null | undefined): IncomeEntry[] {
  if (!doc) return [];
  const list = [...(doc.entries ?? [])];
  const rest = round((Number(doc.amount) || 0) - incomeTotal(list));
  if (rest) {
    const when = toDate(list.length ? doc.updatedAt : doc.createdAt);
    list.push({ id: list.length ? `${OLD_TOTAL_ID}-${list.length}` : OLD_TOTAL_ID, amount: rest, source: "", note: "", date: dayIn(doc.month, when), at: (when ?? new Date(`${doc.month}-01T00:00:00`)).toISOString() });
  }
  return list;
}

export type IncomeInput = { amount: number; source: string; note: string; date: string };

export function addEntry(list: IncomeEntry[], id: string, v: IncomeInput, now = new Date()): IncomeEntry[] {
  return [...list, { id, ...v, amount: round(v.amount), at: now.toISOString() }];
}

export function editEntry(list: IncomeEntry[], id: string, v: IncomeInput, now = new Date()): IncomeEntry[] {
  return list.map((e) => {
    if (e.id !== id) return e;
    const amount = round(v.amount);
    return { ...e, ...v, amount, ...(amount !== e.amount ? { was: e.amount, editedAt: now.toISOString() } : {}) };
  });
}

export type IncomeDay = { date: string; total: number; rows: (IncomeEntry & { running: number })[] };

/** Newest day first, each entry with the month's total after it. */
export function incomeDays(list: IncomeEntry[]): IncomeDay[] {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  const days: IncomeDay[] = [];
  let running = 0;
  for (const e of sorted) {
    running = round(running + e.amount);
    let day = days[days.length - 1];
    if (day?.date !== e.date) days.push((day = { date: e.date, total: 0, rows: [] }));
    day.total = round(day.total + e.amount);
    day.rows.unshift({ ...e, running });
  }
  return days.reverse();
}
