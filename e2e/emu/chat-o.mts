/**
 * QA only: Chat O (2026-12-25) Add Income page with a day by day history, on the real app against the
 * emulators (repo rules). Old income (one total, no entries) shows as one entry; adding more keeps
 * every amount with its day; edit keeps the old amount; delete; Home total = sum; two saves at once.
 * Needs Firestore :8181, Auth :9099, vite emu :8098.
 * Run: node --experimental-transform-types e2e/emu/chat-o.mts <playwright index.mjs> <shot dir> <chromium|webkit>
 */
import fs from "node:fs";
import { doc, getDoc, runTransaction, serverTimestamp, setDoc, Timestamp } from "firebase/firestore";
import { APP, checker, deviceOpts, loadPlaywright, login, person } from "./helpers.mts";
import { incomeEntries, incomeTotal } from "../../src/lib/income.ts";

const [pwPath, shots, engineArg] = process.argv.slice(2);
const engine = (engineArg ?? "chromium") as "chromium" | "webkit";
fs.mkdirSync(shots!, { recursive: true });
const pw = await loadPlaywright(pwPath!);
const browser = await (engine === "webkit" ? pw.webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : pw.chromium.launch({ channel: "chrome" }));
let page: any;
const { check, report } = checker(async (n) => void (await page?.screenshot({ path: `${shots}/fail-o-${engine}-${n.slice(0, 20).replace(/\W/g, "_")}.png` })));
const must = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const shot = async (name: string) => { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${name}-${engine}.png`, fullPage: true }); };

const u = await person(`Inc${engine}${Date.now() % 100000}`);
const d = new Date();
const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const ref = doc(u.db, "monthlyIncome", `${u.uid}_${month}`);
// Saved the old way (one total, no entries) on the 1st.
await setDoc(ref, { userId: u.uid, month, amount: 50000, createdAt: Timestamp.fromDate(new Date(`${month}-01T10:00:00`)), updatedAt: Timestamp.fromDate(new Date(`${month}-01T10:00:00`)) });

for (const dark of [false]) {
  const ctx = await browser.newContext(deviceOpts(engine, 390, dark));
  await ctx.addInitScript(() => { try { localStorage.setItem("dp-install-ask", JSON.stringify({ n: 3, at: Date.now() })); } catch {} });
  page = await ctx.newPage();
}
await login(page, u);
// Same transaction as changeIncome() in src/lib/data.ts (that file needs the browser build).
const changeIncome = (_uid: string, _m: string, change: (l: any[]) => any[]) =>
  runTransaction(u.db, async (tx) => {
    const old = (await tx.get(ref)).data() as any;
    const entries = change(incomeEntries(old));
    tx.set(ref, { userId: u.uid, month, amount: incomeTotal(entries), entries, createdAt: old?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
  });
const data = async () => (await getDoc(ref)).data() as any;

await check("Home: Add Income opens the page; old income shows as one entry", async () => {
  await page.goto(`${APP}/`);
  await page.getByText("Add Income").first().click();
  await page.waitForURL("**/add-income**");
  await page.getByRole("heading", { name: "Income history" }).waitFor({ timeout: 20000 });
  await page.getByText("Added once in").waitFor();
  must((await page.locator("ol > li").count()) === 1, "one day");
  await shot("income-old");
});

await check("add 10,000 more: two entries, total 60,000, saved with entries", async () => {
  await page.locator("#income-amount").fill("10000");
  await page.getByRole("button", { name: "Salary" }).click();
  await page.locator("#income-note").fill("Bonus");
  await page.getByRole("button", { name: "Add Income" }).last().click();
  await page.getByText("Added 2 times in").waitFor({ timeout: 15000 });
  must((await page.locator("#income-amount").inputValue()) === "", "form not cleared");
  const x = await data();
  must(x.amount === 60000 && x.entries.length === 2, `doc ${JSON.stringify(x)}`);
  await page.getByText("Total became ₹60,000").waitFor();
  await shot("income-two");
});

await check("tap an entry: details; edit keeps the old amount", async () => {
  await page.getByRole("button", { name: /Bonus/ }).click();
  await page.getByText(/Saved on/).first().waitFor();
  await shot("income-open");
  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.getByRole("heading", { name: "Edit Income" }).waitFor();
  must((await page.locator("#income-amount").inputValue()) === "10000", "edit not filled");
  await page.locator("#income-amount").fill("12000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Total became ₹62,000").waitFor({ timeout: 15000 });
  const e = (await data()).entries.find((z: any) => z.note === "Bonus");
  must(e.amount === 12000 && e.was === 10000, `entry ${JSON.stringify(e)}`);
});

await check("empty or zero amount is refused", async () => {
  await page.locator("#income-amount").fill("0");
  await page.getByRole("button", { name: "Add Income" }).last().click();
  await page.getByRole("alert").waitFor();
  must((await data()).entries.length === 2, "saved a zero");
  await page.locator("#income-amount").fill("");
});

await check("two phones save at the same time: both kept", async () => {
  const mk = (id: string, amount: number) => (l: any[]) => [...l, { id, amount, source: "", note: "", date: `${month}-01`, at: new Date().toISOString() }];
  await Promise.all([changeIncome(u.uid, month, mk("p1", 100)), changeIncome(u.uid, month, mk("p2", 200))]);
  const x = await data();
  must(x.amount === 62300 && x.entries.length === 4, `doc ${x.amount} ${x.entries.length}`);
});

await check("delete one: total goes down, Home shows the sum", async () => {
  await page.reload();
  await page.getByText("Added 4 times in").waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /Bonus/ }).click();
  await page.getByRole("button", { name: "Delete" }).first().click();
  await page.getByText("income will change from ₹62,300 to ₹50,300").waitFor();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await page.getByText("Added 3 times in").waitFor({ timeout: 15000 });
  must((await data()).amount === 50300, "doc total");
  await page.goto(`${APP}/`);
  await page.getByText("₹50,300").first().waitFor({ timeout: 20000 });
});

await check("dark 390 + 360: nothing sticks out", async () => {
  for (const [w, dark] of [[390, true], [360, false]] as const) {
    const ctx = await browser.newContext(deviceOpts(engine, w, dark));
    await ctx.addInitScript((dk: boolean) => { try { localStorage.setItem("dp-install-ask", JSON.stringify({ n: 3, at: Date.now() })); sessionStorage.setItem("dp-intro-played", "1"); if (dk) localStorage.setItem("expense-harmony-theme", "dark"); } catch {} }, dark);
    page = await ctx.newPage();
    await login(page, u);
    await page.goto(`${APP}/add-income`);
    await page.getByText("Added 3 times in").waitFor({ timeout: 20000 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    must(wide <= 0, `page ${wide}px too wide at ${w}`);
    await shot(`income-${w}${dark ? "-dark" : ""}`);
  }
});

await browser.close();
process.exit(report() ? 0 : 1);
