// Financial insights: numbers, thresholds, "not enough data" and limits.
// Run: node --experimental-transform-types scripts/test-insights.mts
import { budgetAlert, insightCandidates, insightState, instantNotes, monthlyReport, notesFor, pickInsight, unusualExpense, usableMonths, INSIGHTS_PER_WEEK } from "../api/cron/notify.ts";
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) fails++;
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
};
const yes = (name: string, v: unknown) => eq(name, !!v, true);
type E = any;
const e = (date: string, amount: number, category = "Food", x: E = {}): E => ({ id: `${date}-${category}-${amount}-${Math.random()}`, date, amount, category, ...x });
const days = (m: string, list: number[], amount: number, cat = "Food") => list.map((d) => e(`${m}-${String(d).padStart(2, "0")}`, amount, cat));
const even = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27];
const ids = (xs: any[]) => xs.map((n) => n.id.replace("insight-", ""));
const find = (xs: any[], p: string) => xs.find((n) => n.id.startsWith(`insight-${p}`));

/* enough data? */
const oct = days("2026-10", even, 200), nov = days("2026-11", even, 200);
eq("usable: both months", usableMonths([...oct, ...nov], "2026-12"), ["2026-11", "2026-10"]);
eq("usable: started mid November = not comparable", usableMonths(days("2026-11", [15, 17, 19, 21, 23, 25], 200), "2026-12"), []);
eq("usable: only 4 entries", usableMonths(days("2026-11", [1, 2, 3, 4], 200), "2026-12"), []);
eq("no history: nothing", insightCandidates({ expenses: days("2026-12", even, 900), today: "2026-12-14", budget: 0 }).length, 0);
eq("no expenses: nothing", insightCandidates({ expenses: [], today: "2026-12-14", budget: 5000 }).length, 0);
eq("normal month: no alert", insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13], 210)], today: "2026-12-14", budget: 0 }).filter((n) => n.data!.insight === "spending").length, 0);

/* a partial month is compared with the same days only */
const high = insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13], 400)], today: "2026-12-14", budget: 0 });
const h = find(high, "high");
yes("high month found", h);
yes("high: exact amounts (7x400 vs 7x200)", h.body.includes("₹2,800") && h.body.includes("₹1,400"));
yes("high: 100%", h.title.includes("100%"));
yes("high: says which days and months", h.rich.fullMessage.includes("days 1 to 14") && h.rich.fullMessage.includes("October, November"));
const cat = find(high, "cat");
yes("category alert too", cat && cat.title.includes("Food"));
eq("before day 7 no month alert", ids(insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 2, 3, 4, 5], 2000)], today: "2026-12-05", budget: 0 })).filter((x) => /^(high|cat)/.test(x)), []);
yes("future-dated expenses are ignored", !find(insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13], 200), ...days("2026-12", [28, 29, 30], 9000)], today: "2026-12-14", budget: 0 }), "high"));

/* budget page entries never mix into spending */
yes("budget entries do not raise spending", !find(insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13], 200), e("2026-12-10", 20000, "Bills", { isBudgetExpense: true })], today: "2026-12-14", budget: 0 }), "high"));

/* small spends */
const tea = Array.from({ length: 12 }, (_, i) => e(`2026-12-${String(i + 1).padStart(2, "0")}`, 100, "Food"));
const sm = find(insightCandidates({ expenses: tea, today: "2026-12-14", budget: 0 }), "small");
yes("small spends: 12 x 100", sm && sm.body.includes("12 small") && sm.body.includes("₹1,200"));
yes("small spends: 9 is not enough", !find(insightCandidates({ expenses: tea.slice(0, 9), today: "2026-12-14", budget: 0 }), "small"));

/* week */
const weekly = [...oct, ...nov, ...days("2026-12", [1, 3, 5], 200), ...days("2026-12", [8, 9, 10, 11, 12, 13], 500)];
yes("heavy week", find(insightCandidates({ expenses: weekly, today: "2026-12-14", budget: 0 }), "week"));

/* good news and saving */
const low = insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13, 15, 17], 100)], today: "2026-12-18", budget: 0 });
yes("achievement: less than usual", find(low, "less")?.body.includes("₹900"));
yes("achievement: not when entries stopped", !find(insightCandidates({ expenses: [...oct, ...nov, ...days("2026-12", [1, 3], 100)], today: "2026-12-18", budget: 0 }), "less"));
const sv = find(low, "save");
yes("saving: 10% of the real average (2800)", sv && sv.body.includes("₹2,800") && sv.body.includes("₹280"));
yes("saving: called an estimate", sv.rich.fullMessage.includes("estimate"));
yes("saving: never for EMI", !find(insightCandidates({ expenses: [...days("2026-10", even, 900, "EMI"), ...days("2026-11", even, 900, "EMI")], today: "2026-12-18", budget: 0 }), "save"));

/* budget */
const b = (d: number, amt: number, x: E = {}) => e(`2026-12-${String(d).padStart(2, "0")}`, amt, "Bills", { isBudgetExpense: true, ...x });
eq("budget 79%: nothing", budgetAlert([b(1, 790)], 1000, "2026-12-14", 0), null);
eq("budget 80%", budgetAlert([b(1, 800)], 1000, "2026-12-14", 0)!.level, 80);
eq("budget 100%", budgetAlert([b(1, 800), b(2, 200)], 1000, "2026-12-14", 80)!.level, 100);
eq("budget: same level is not sent again", budgetAlert([b(1, 850)], 1000, "2026-12-14", 80), null);
eq("budget: profit raises what is left", budgetAlert([b(1, 900), b(2, -200)], 1000, "2026-12-14", 0), null);
eq("budget: chosen month counts, not the date", budgetAlert([b(1, 900, { budgetMonth: "2026-11" })], 1000, "2026-12-14", 0), null);
eq("budget: another month's date, this month chosen", budgetAlert([e("2026-11-30", 900, "Bills", { isBudgetExpense: true, budgetMonth: "2026-12" })], 1000, "2026-12-14", 0)!.level, 80);
yes("budget pace", find(insightCandidates({ expenses: [1, 3, 5, 7, 9, 11].map((d) => b(d, 1000)), today: "2026-12-12", budget: 10000 }), "pace"));
yes("budget pace: one big rent is not repeated", !find(insightCandidates({ expenses: [b(1, 6000), ...[3, 5, 7, 9].map((d) => b(d, 50))], today: "2026-12-12", budget: 10000 }), "pace"));

/* unusual expense */
const lunches = days("2026-12", [1, 2, 3, 4, 5, 6, 7, 8], 150);
yes("unusual: 2000 against 150", unusualExpense(e("2026-12-14", 2000), lunches)?.body.includes("₹150"));
eq("unusual: 7 earlier is not enough", unusualExpense(e("2026-12-14", 2000), lunches.slice(1)), null);
eq("unusual: 400 is fine", unusualExpense(e("2026-12-14", 400), lunches), null);
eq("unusual: first of its category", unusualExpense(e("2026-12-14", 90000, "Travel"), lunches), null);

/* limits and preferences */
const all = high;
const p0 = pickInsight(all, {}, {}, "2026-12-14")!;
let st: any = insightState({}, p0, "2026-12-14");
eq("one a day", pickInsight(all, st, {}, "2026-12-14"), undefined);
yes("next day: another one, not the same", pickInsight(all, st, {}, "2026-12-15") && pickInsight(all, st, {}, "2026-12-15")!.id !== p0.id);
eq("switched off", pickInsight(all.filter((n) => n.data!.insight === "spending"), {}, { spendingAlerts: false }, "2026-12-14"), undefined);
st = { insightLog: ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"] };
eq(`max ${INSIGHTS_PER_WEEK} in 7 days`, pickInsight(all, st, {}, "2026-12-14"), undefined);
eq("saving idea at most weekly", pickInsight([sv], { savingAt: "2026-12-10" }, {}, "2026-12-14"), undefined);

/* month report */
const rep = monthlyReport({ expenses: [...oct, ...days("2026-11", even, 300), e("2026-11-10", 1000, "Shopping")], month: "2026-11", income: 20000, budget: 0 })!;
yes("report: totals (14x300 + 1000 = 5200)", rep.body.includes("₹5,200") && rep.body.includes("₹14,800"));
yes("report: compares two full months", rep.rich!.fullMessage!.includes("₹2,400 more"));
eq("report: exactly 3 steps", rep.rich!.fullMessage!.split("## Try this in December\n")[1]!.split("\n\n")[0]!.split("\n").length, 3);
eq("report: under 5 expenses = none", monthlyReport({ expenses: days("2026-11", [1, 2, 3, 4], 100), month: "2026-11", income: 0, budget: 0 }), null);
const solo = monthlyReport({ expenses: days("2026-11", even, 300), month: "2026-11", income: 0, budget: 0 })!;
yes("report: no comparison without a month before", !solo.rich!.fullMessage!.includes("Compared with"));
yes("report: no income = no savings figure", !solo.rich!.figures!.some((f) => /Kept|Overspent|Income/.test(f.label)));
const over = monthlyReport({ expenses: days("2026-11", even, 300), month: "2026-11", income: 1000, budget: 0 })!;
yes("report: spent more than income", over.body.includes("₹3,200 more than your income"));
yes("no text has an unfilled {value}, NaN or undefined", ![...high, ...low, rep, solo, over].some((n) => /\{\w+\}|NaN|undefined|Infinity/.test(JSON.stringify(n))));

/* through the scheduled run */
const db = (expenses: E[], docs: Record<string, any> = {}) => ({ get: async (p: string) => docs[p] ?? null, list: async () => [], expensesSince: async () => expenses, familyExpensesSince: async () => [] }) as any;
const at = (iso: string) => { Date.now = () => Date.parse(iso); };
const real = Date.now;
at("2026-12-14T11:45:00Z"); // 17:15 IST
const highList = [...oct, ...nov, ...days("2026-12", [1, 3, 5, 7, 9, 11, 13], 400)];
const run = await notesFor(db(highList), "u", { language: "en" }, "evening");
eq("evening: the insight replaces the usual text", run.notes.length, 1);
eq("evening: it is the insight", run.notes[0]!.id, "insight-high-2026-12");
yes("evening: insights off = the usual text", !(await notesFor(db(highList), "u", { notificationPrefs: { spendingAlerts: false, savingInsights: false, achievements: false } }, "evening")).notes[0]?.data?.insight);
at("2026-12-02T04:00:00Z"); // the run of the 1st was missed
const m = await notesFor(db([...oct, ...nov], { "monthlyIncome/u_2026-11": { amount: 9000 } }), "u", {}, "morning");
eq("month report on the 2nd when missed", m.notes[0]!.id, "month-report-2026-11");
eq("month report only once", (await notesFor(db([...oct, ...nov], { "users/u/notifState/state": m.state }), "u", {}, "morning")).notes.some((n) => n.id?.startsWith("month-report")), false);
yes("month report off", !(await notesFor(db([...oct, ...nov]), "u", { notificationPrefs: { monthlyReport: false } }, "morning")).notes.some((n) => n.id?.startsWith("month-report")));
at("2026-12-14T07:00:00Z");
const nowE = e("2026-12-14", 2000, "Food", { createdAt: "2026-12-14T06:59:00Z" });
eq("instant: new unusual expense", (await instantNotes(db([...lunches, nowE]), "u", {}, {})).notes.length, 1);
eq("instant: edited old expense stays quiet", (await instantNotes(db([...lunches, { ...nowE, createdAt: "2026-12-14T03:00:00Z" }]), "u", {}, {})).notes.length, 0);
const lim = await instantNotes(db([b(1, 900)], { "budgets/u_2026-12": { budget: 1000 } }), "u", {}, {});
eq("instant: budget limit", [lim.notes[0]!.id, lim.state["budget_2026-12"]], ["budget-alert-2026-12-80", 80]);
Date.now = real;
console.log("\n--- month report ---\n" + rep.title + "\n" + rep.rich!.fullMessage);
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
