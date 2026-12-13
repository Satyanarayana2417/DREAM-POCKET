// Notification variety, update reminders and push links. Run: node --experimental-transform-types scripts/test-notify.mts
import { notesFor, pickVariant, streakDays, compareVersions, updateStep, pushMessage, dayNumber } from "../api/cron/notify.ts";
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) fails++;
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
};
const yes = (name: string, v: boolean) => eq(name, v, true);

/* ---------------------------------------------------------------- pure */
const opts = [{ id: "a" }, { id: "b" }, { id: "c" }];
for (let seed = 0; seed < 30; seed++) yes(`pickVariant never repeats last (seed ${seed})`, pickVariant(opts, "b", seed)!.id !== "b");
eq("pickVariant single option repeats", pickVariant([{ id: "a" }], "a", 5)!.id, "a");
eq("pickVariant empty", pickVariant([], "a", 1), undefined);
eq("streak 3", streakDays(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-08"], "2026-12-12"), 3);
eq("streak 0", streakDays(["2026-12-10"], "2026-12-12"), 0);
eq("streak ISO dates", streakDays(["2026-12-12T10:00:00Z", "2026-12-11"], "2026-12-12"), 2);
eq("version 2.10 > 2.9", compareVersions("2.10.0", "2.9.1") > 0, true);
eq("version equal", compareVersions("2.7", "2.7.0"), 0);
eq("version older", compareVersions("2.6.9", "2.7.0") < 0, true);

eq("update: unknown user version", updateStep("2.8.0", undefined, undefined, "2026-12-13", "morning"), null);
eq("update: already newest", updateStep("2.8.0", "2.8.0", undefined, "2026-12-13", "morning"), null);
eq("update: newer than latest", updateStep("2.8.0", "2.9.0", undefined, "2026-12-13", "morning"), null);
eq("update: no latest", updateStep(null, "2.7.0", undefined, "2026-12-13", "morning"), null);
eq("update: first notice any slot", updateStep("2.8.0", "2.7.0", undefined, "2026-12-13", "night"), 0);
eq("update: new version restarts", updateStep("2.9.0", "2.7.0", { v: "2.8.0", n: 4, at: "2026-12-01" }, "2026-12-13", "midday"), 0);
const s1 = { v: "2.8.0", n: 1, at: "2026-12-13" };
eq("update: same day no reminder", updateStep("2.8.0", "2.7.0", s1, "2026-12-13", "evening"), null);
eq("update: day 1 morning no", updateStep("2.8.0", "2.7.0", s1, "2026-12-14", "morning"), null);
eq("update: day 1 evening reminder 1", updateStep("2.8.0", "2.7.0", s1, "2026-12-14", "evening"), 1);
const s2 = { ...s1, n: 2 };
eq("update: day 2 no", updateStep("2.8.0", "2.7.0", s2, "2026-12-15", "midday"), null);
eq("update: day 3 midday reminder 2", updateStep("2.8.0", "2.7.0", s2, "2026-12-16", "midday"), 2);
const s3 = { ...s1, n: 3 };
eq("update: day 7 morning reminder 3", updateStep("2.8.0", "2.7.0", s3, "2026-12-20", "morning"), 3);
eq("update: day 6 no", updateStep("2.8.0", "2.7.0", s3, "2026-12-19", "morning"), null);
eq("update: after 3 reminders nothing", updateStep("2.8.0", "2.7.0", { ...s1, n: 4 }, "2026-12-30", "morning"), null);
eq("update: updated meanwhile", updateStep("2.8.0", "2.8.0", s2, "2026-12-16", "midday"), null);

const pm = pushMessage("tok", { title: "x", body: "y", category: "budget", route: "/budget" }).message;
eq("push carries relative url", pm.data.url, "/budget");
eq("push carries absolute link", pm.webpush.fcm_options.link.endsWith("/budget"), true);

/* ------------------------------------------------------- notesFor run */
// Fake Firestore: one user with expenses over 6 weeks, a budget, a group with activity.
const realNow = Date.now;
const istAt = (ymd: string, hour: number) => Date.parse(`${ymd}T${String(hour).padStart(2, "0")}:30:00Z`) - 5.5 * 3600 * 1000;
const cats = ["Food", "Groceries", "Travel", "Shopping", "Bills"];
function makeDb(today: string, store: Map<string, any>, withExpenses = true) {
  const expenses: any[] = [];
  if (withExpenses) {
    for (let i = 1; i <= 45; i++) {
      const d = new Date(Date.parse(`${today}T00:00:00Z`) - i * 86400000).toISOString().slice(0, 10);
      if (i % 4 === 0) continue; // some empty days
      expenses.push({ amount: 100 + ((i * 37) % 400), date: d, category: cats[i % cats.length] });
      if (i % 3 === 0) expenses.push({ amount: 1500, date: d, isBudgetExpense: true, category: "Bills" });
    }
    if (dayNumber(today) % 2 === 0) expenses.push({ amount: 240, date: today, category: "Food" }, { amount: 90, date: today, category: "Travel" });
  }
  return {
    get: async (p: string) => (p.startsWith("budgets/") ? { budget: 30000 } : (store.get(p) ?? null)),
    expensesSince: async () => expenses,
    list: async (p: string) => (p === "families" ? [{ id: "fam1", data: { familyName: "Home", memberIds: ["u1", "u2"] } }] : []),
    familyExpensesSince: async (_id: string, from: string) =>
      dayNumber(from) % 3 === 0 ? [{ amount: 500, date: from, addedBy: "u2" }, { amount: 50, date: from, addedBy: "u1" }] : [],
  } as any;
}

const store = new Map<string, any>();
const bySlot: Record<string, { day: string; title: string; body: string; route: string }[]> = {};
const user = { language: "en", createdAt: "2026-01-01T00:00:00Z", appVersion: "2.7.0" };
const days = Array.from({ length: 21 }, (_, i) => new Date(Date.parse("2026-12-02T00:00:00Z") + i * 86400000).toISOString().slice(0, 10));
const updates: string[] = [];
for (const day of days) {
  for (const [slot, hour] of [["morning", 9], ["midday", 13], ["evening", 17], ["night", 21]] as const) {
    Date.now = () => istAt(day, hour);
    const db = makeDb(day, store);
    const { notes, state } = await notesFor(db, "u1", user, slot, day >= "2026-12-05" ? "2.8.0" : "2.7.0");
    store.set("users/u1/notifState/state", JSON.parse(JSON.stringify(state)));
    for (const n of notes) {
      if (n.category === "update") updates.push(`${day} ${slot}`);
      else if (n.category !== "budget" || !/budget used|80%/i.test(n.title)) (bySlot[slot] ??= []).push({ day, title: n.title, body: n.body, route: n.route });
      yes(`route is an app page (${n.route})`, /^\/(add-expense|expenses|reports|budget|whats-new|family-budget(\/\w+)?)?$/.test(n.route));
    }
  }
}
Date.now = realNow;
for (const [slot, list] of Object.entries(bySlot)) {
  let repeats = 0;
  for (let i = 1; i < list.length; i++) if (list[i]!.title === list[i - 1]!.title && list[i]!.body === list[i - 1]!.body) repeats++;
  eq(`${slot}: no text repeats on consecutive days`, repeats, 0);
  const distinct = new Set(list.map((x) => x.title.replace(/[\d,₹]+/g, "#"))).size;
  yes(`${slot}: at least 3 different kinds over 3 weeks (${distinct})`, distinct >= 3);
}
eq("update notices: first + 3 reminders at different times", updates, ["2026-12-05 morning", "2026-12-06 evening", "2026-12-08 midday", "2026-12-12 morning"]);
yes("group activity appears in the evening", (bySlot.evening ?? []).some((n) => n.route === "/family-budget/fam1"));
console.log("\nSample week (evening):");
for (const n of (bySlot.evening ?? []).slice(0, 7)) console.log(" ", n.day, "|", n.title, "|", n.body, "->", n.route);
console.log("Sample week (night):");
for (const n of (bySlot.night ?? []).slice(0, 7)) console.log(" ", n.day, "|", n.title, "|", n.body, "->", n.route);

// A brand-new account with no expenses still gets changing texts at midday/night.
const empty = new Map<string, any>();
const emptyTitles: string[] = [];
for (const day of days.slice(0, 6)) {
  Date.now = () => istAt(day, 13);
  const r = await notesFor(makeDb(day, empty, false), "u9", { language: "en", createdAt: "2026-01-01T00:00:00Z" }, "midday");
  empty.set("users/u9/notifState/state", JSON.parse(JSON.stringify(r.state)));
  emptyTitles.push(r.notes[0]!.title);
}
Date.now = realNow;
let emptyRepeats = 0;
for (let i = 1; i < emptyTitles.length; i++) if (emptyTitles[i] === emptyTitles[i - 1]) emptyRepeats++;
eq("empty account midday never repeats", emptyRepeats, 0);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
