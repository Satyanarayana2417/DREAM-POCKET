/** Income entries logic: node --experimental-transform-types scripts/test-income.mts */
import assert from "node:assert/strict";
import { addEntry, editEntry, incomeDays, incomeEntries, incomeTotal } from "../src/lib/income.ts";
const ts = (s: string) => ({ toDate: () => new Date(s) });
const v = (amount: number, date: string) => ({ amount, source: "Salary", note: "", date });

assert.deepEqual(incomeEntries(null), []);
// Income saved before history existed: one entry on the day it was added.
const old = incomeEntries({ month: "2026-12", amount: 50000, createdAt: ts("2026-12-01T10:00:00") });
assert.equal(old.length, 1);
assert.deepEqual([old[0]!.amount, old[0]!.date], [50000, "2026-12-01"]);
// Saved in another month (income typed in later): the 1st, never a day outside the month.
assert.equal(incomeEntries({ month: "2026-11", amount: 5, createdAt: ts("2026-12-03T10:00:00") })[0]!.date, "2026-11-01");
// The founder's example: first income, then more on the 10th.
let list = addEntry(old, "a", v(10000, "2026-12-10"), new Date("2026-12-10T09:00:00Z"));
assert.equal(incomeTotal(list), 60000);
list = addEntry(list, "b", v(500.1, "2026-12-10"), new Date("2026-12-10T12:00:00Z"));
list = addEntry(list, "c", v(0.2, "2026-12-05"), new Date("2026-12-11T12:00:00Z"));
assert.equal(incomeTotal(list), 60500.3);
const days = incomeDays(list);
assert.deepEqual(days.map((d) => [d.date, d.total]), [["2026-12-10", 10500.1], ["2026-12-05", 0.2], ["2026-12-01", 50000]]);
assert.deepEqual(days[0]!.rows.map((r) => [r.id, r.running]), [["b", 60500.3], ["a", 60000.2]]);
// Correcting an amount keeps what it was; changing only the date does not.
const ed = editEntry(list, "a", v(12000, "2026-12-10")).find((e) => e.id === "a")!;
assert.deepEqual([ed.amount, ed.was, !!ed.editedAt], [12000, 10000, true]);
assert.equal(editEntry(list, "a", v(10000, "2026-12-09")).find((e) => e.id === "a")!.was, undefined);
// A phone still on the old version overwrote the total: the difference shows, sums still match.
const mixed = incomeEntries({ month: "2026-12", amount: 55000, entries: list, updatedAt: ts("2026-12-12T10:00:00") });
assert.equal(incomeTotal(mixed), 55000);
assert.equal(new Set(mixed.map((e) => e.id)).size, mixed.length);
console.log("income: ALL PASS");
