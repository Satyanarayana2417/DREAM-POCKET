/**
 * QA only: store / install screenshots (public/screenshots) with sample data on the emulators.
 * Phone shots are 400x800 CSS px at 2x (800x1600, 1:2 = Play's tallest allowed), desktop 1440x900.
 * Run: node --experimental-transform-types e2e/emu/store-shots.mts <playwright index.mjs> <out dir>
 */
import fs from "node:fs";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { APP, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";

const [pwPath, out] = process.argv.slice(2);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(out!, { recursive: true });

await resetEmulators();
const me = await person("Siva");
const day = (n: number) => { const d = new Date(); d.setDate(Math.max(1, d.getDate() - n)); return d.toISOString().slice(0, 10); };
const rows: [string, number, string, number, string][] = [
  ["Vegetables and fruits", 420, "Groceries", 0, "upi"],
  ["Lunch with team", 380, "Food", 0, "upi"],
  ["Electricity bill", 1640, "Bills", 1, "upi"],
  ["Auto to office", 120, "Travel", 1, "cash"],
  ["Monthly groceries", 3250, "Groceries", 2, "card"],
  ["Pharmacy", 560, "Healthcare", 3, "upi"],
  ["Movie tickets", 600, "Entertainment", 4, "upi"],
  ["Mobile recharge", 299, "Utilities", 5, "upi"],
  ["School books", 1150, "Education", 6, "cash"],
  ["Shirt", 899, "Shopping", 7, "card"],
  ["Petrol", 1000, "Travel", 8, "upi"],
  ["Dinner", 740, "Food", 9, "upi"],
];
for (const [title, amount, category, ago, paymentMethod] of rows) {
  await addDoc(collection(me.db, "expenses"), { userId: me.uid, title, amount, category, date: day(ago), paymentType: paymentMethod === "cash" ? "cash" : "online", paymentMethod, description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

const browser = await pw.chromium.launch({ channel: "chrome", headless: true });
const shots: [string, string, number, number, number][] = [
  ["home", "/", 400, 800, 2],
  ["history", "/expenses", 400, 800, 2],
  ["reports", "/reports", 400, 800, 2],
  ["add-expense", "/add-expense", 400, 800, 2],
  ["home-wide", "/", 1440, 900, 1],
];
const ctxPhone = await browser.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light" });
const ctxWide = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
for (const ctx of [ctxPhone, ctxWide]) {
  const page = await ctx.newPage();
  await login(page, me);
  for (const [name, path, w] of shots) {
    if ((w > 1000) !== (ctx === ctxWide)) continue;
    await page.goto(`${APP}${path}`);
    await page.waitForTimeout(3500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log("shot", name);
  }
}
await browser.close();
process.exit(0);
