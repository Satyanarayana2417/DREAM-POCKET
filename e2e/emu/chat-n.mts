/**
 * QA only: Chat N (2026-12-25). Category popup, install sheet, computer screen, notification page,
 * money insights end to end (the REAL api/cron/notify.ts against the emulators), settings.
 * Needs Firestore :8181, Auth :9099, vite emu :8098. Parts can run side by side, except money chromium and
 * money webkit: a scheduled run serves every user on the emulator, so each would use up the other one's report.
 *   node --experimental-transform-types e2e/emu/chat-n.mts <playwright index.mjs> <shot dir> setup
 *   ... install <chromium|webkit>      ... money <chromium|webkit>
 */
import fs from "node:fs";
import { APP, FS, PROJECT, checker, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";
import { loadApi, pushes } from "./api-under-test.mts";

const [pwPath, shots, part, engineArg] = process.argv.slice(2);
const engine = (engineArg ?? "chromium") as "chromium" | "webkit";
fs.mkdirSync(shots!, { recursive: true });
if (part === "setup") {
  await resetEmulators();
  console.log("emulators reset");
  process.exit(0);
}
const pw = await loadPlaywright(pwPath!);
const browser = await (engine === "webkit" ? pw.webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : pw.chromium.launch({ channel: "chrome" }));
let cur: any;
let failN = 0;
const { check, report } = checker(async () => void (await cur?.screenshot({ path: `${shots}/fail-${part}-${engine}-${++failN}.png` })));
const must = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const shot = async (page: any, name: string) => { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}-${engine}.png` }); };
const open = async (width: number, dark = false, extra: object = {}) => {
  const ctx = await browser.newContext({ ...deviceOpts(engine, width, dark), ...extra });
  await ctx.addInitScript((d: boolean) => { try { sessionStorage.setItem("dp-intro-played", "1"); if (d) localStorage.setItem("expense-harmony-theme", "dark"); } catch {} }, dark);
  cur = await ctx.newPage();
  return cur;
};
/** Nothing inside `sel` may stick out of it to the right or left. */
const noOverflow = async (page: any, sel: string) => {
  const bad = await page.locator(sel).last().evaluate((el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return [...el.querySelectorAll("input,button,p,h1,h2,img,dl")].filter((x) => { const b = x.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((x) => x.outerHTML.slice(0, 90));
  });
  must(!bad.length, `sticks out: ${bad.join(" | ")}`);
};
const fits = async (page: any) => must(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "page scrolls sideways");

if (part === "install") {
  const sheet = '[role="dialog"]';
  if (engine === "webkit") {
    await check("iPhone: sheet opens by itself, 3 steps, stays closed after Not now", async () => {
      const page = await open(390);
      await page.goto(`${APP}/login`);
      await page.getByText("Install Dream Pocket on your iPhone").waitFor({ timeout: 20000 });
      await shot(page, "ios-1");
      await noOverflow(page, sheet);
      must(!(await page.getByRole("button", { name: "Install App" }).count()), "fake install button on iPhone");
      await page.getByRole("button", { name: "Show Me How to Install" }).click();
      for (const [i, title] of ["Open Share", "Add to Home Screen", "Confirm"].entries()) {
        await page.locator(sheet).getByRole("heading", { name: title }).waitFor();
        await page.waitForTimeout(900);
        await shot(page, `ios-step${i + 1}`);
        await noOverflow(page, sheet);
        await page.getByRole("button", { name: i < 2 ? "Next" : "Got It" }).click();
      }
      await page.reload();
      await page.waitForTimeout(5000);
      must(!(await page.locator(sheet).count()), "asked again right after closing");
    });
    await check("iPhone, Chrome browser, dark, 360: says to use Safari", async () => {
      const page = await open(360, true, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1" });
      await page.goto(`${APP}/login`);
      await page.getByText(/open Dream Pocket in Safari/).waitFor({ timeout: 20000 });
      await shot(page, "ios-chrome-dark");
      await noOverflow(page, sheet);
    });
    await check("already on the Home Screen: no sheet", async () => {
      const page = await open(390);
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
      await page.goto(`${APP}/login`);
      await page.waitForTimeout(5000);
      must(!(await page.locator(sheet).count()), "sheet shown in the installed app");
    });
  } else {
    const fakePrompt = (page: any, outcome: string) => page.evaluate((o: string) => {
      const e: any = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = async () => { (window as any).__prompted = ((window as any).__prompted ?? 0) + 1; };
      e.userChoice = Promise.resolve({ outcome: o, platform: "web" });
      window.dispatchEvent(e);
    }, outcome);
    await check("Android: sheet by itself, Install App opens the browser's popup, then success", async () => {
      const page = await open(390);
      await page.goto(`${APP}/login`);
      await page.waitForTimeout(3000);
      must(!(await page.locator(sheet).count()), "asked before the browser can install");
      await fakePrompt(page, "accepted");
      await page.getByRole("button", { name: "Install App" }).waitFor({ timeout: 15000 });
      await shot(page, "android-1");
      await noOverflow(page, sheet);
      await page.getByRole("button", { name: "Install App" }).click();
      await page.getByText("Dream Pocket is installed").waitFor();
      must((await page.evaluate(() => (window as any).__prompted)) === 1, "browser popup not called once");
      await shot(page, "android-done");
    });
    await check("Android inside Instagram: Open in Chrome", async () => {
      const page = await open(360, false, { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 300.0" });
      await page.goto(`${APP}/login`);
      const a = page.getByRole("link", { name: "Open in Chrome" });
      await a.waitFor({ timeout: 20000 });
      must((await a.getAttribute("href")).startsWith("intent://"), "not a Chrome link");
      await shot(page, "android-inapp");
    });
    for (const [w, dark] of [[1440, false], [1440, true], [1024, false], [700, false]] as const)
      await check(`computer ${w}${dark ? " dark" : ""}: phone-app screen, no app, no install sheet`, async () => {
        const page = await open(1440, dark, { viewport: { width: w, height: 860 } });
        await page.goto(`${APP}/budget`);
        await page.getByText("Made for your phone.").waitFor({ timeout: 20000 });
        await page.locator('img[alt^="QR code"]').waitFor();
        must(!(await page.locator('input,nav,[role="dialog"]').count()), "app parts are visible");
        await fits(page);
        await shot(page, `desktop-${w}${dark ? "-dark" : ""}`);
      });
    await check("computer: privacy page still opens", async () => {
      const page = await open(1440);
      await page.goto(`${APP}/privacy`);
      await page.getByRole("heading", { name: "Privacy Policy" }).first().waitFor({ timeout: 20000 });
    });
  }
}

if (part === "money") {
  const { POST, GET, realFetch, cleanup } = await loadApi("api/cron/notify.ts");
  const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const toFs = (v: any): any =>
    v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === "string" ? { stringValue: v }
    : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toFs) } }
    : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
  const put = async (p: string, d: object) => {
    const r = await realFetch(`${DOCS}/${p}`, { method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify(toFs(d).mapValue) });
    must(r.ok, `seed ${p} ${r.status}`);
  };
  const read = async (p: string) => (await (await realFetch(`${DOCS}/${p}`, { headers: { authorization: "Bearer owner" } })).json()) as any;
  const u = await person(`Money${engine}`);
  // An account from long ago (new accounts get the getting-started steps instead of the report).
  await realFetch(`${DOCS}/users/${u.uid}?updateMask.fieldPaths=createdAt`, { method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ fields: { createdAt: { stringValue: "2026-01-01T00:00:00Z" } } }) });
  const month = (back: number) => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth() - back, 1)).toISOString().slice(0, 7); };
  const [m0, m1, m2] = [month(0), month(1), month(2)];
  const old = new Date(Date.now() - 86400000 * 3);
  const jobs: Promise<void>[] = [];
  let k = 0;
  const exp = (date: string, amount: number, category: string, x: object = {}) => jobs.push(put(`expenses/${engine}${k++}`, { userId: u.uid, title: category, amount, category, date, createdAt: old, updatedAt: old, ...x }));
  for (const m of [m2, m1]) for (let d = 1; d <= 27; d += 2) exp(`${m}-${String(d).padStart(2, "0")}`, m === m1 ? 300 : 200, d % 4 === 1 ? "Food" : "Shopping");
  const note = (id: string, d: object) => jobs.push(put(`users/${u.uid}/notifications/${id}`, { id, type: "system", read: false, ...d }));
  note("old-plain", { title: "💰 Month so far", body: "You've spent ₹2,300 this month.", route: "/reports", createdAt: new Date(Date.now() - 86400000).toISOString(), data: { category: "insight" } });
  note("old-noroute", { title: "Hello", body: "An old note without a page. https://evil.example/pay", read: true, createdAt: new Date(Date.now() - 86400000 * 9).toISOString() });
  note("rich-web", { title: "How to build an emergency fund in small steps, even when every month feels tight", body: "Short text", fullMessage: "First paragraph with **bold words**.\n\n## Three steps\n- Keep one month of rent aside\n- Add a little every payday\n- <img src=x onerror=window.__xss=1>\n\nRead https://example.com/guide.", imageUrl: "/notif/tip.jpg", actionUrl: "https://example.com/start", actionLabel: "Read the guide", links: [{ label: "More tips", url: "https://example.com/more" }, { label: "Bad", url: "javascript:alert(1)" }], createdAt: new Date(Date.now() - 60000).toISOString(), data: { category: "tip" } });
  await Promise.all(jobs);
  await put(`users/${u.uid}/fcmTokens/tok-${engine}`, { token: `tok-${engine}`, deviceId: "d1", updatedAt: new Date().toISOString() });
  await put(`monthlyIncome/${u.uid}_${m1}`, { userId: u.uid, month: m1, amount: 9000 });
  await put(`budgets/${u.uid}_${m0}`, { userId: u.uid, month: m0, budget: 1000 });

  await check("scheduled run on the 1st: month report saved, short push only", async () => {
    // Both engines share the emulator; each uses its own year-day so the run is not "already done".
    const real = Date.now;
    Date.now = () => Date.parse(`${m0}-0${engine === "webkit" ? 2 : 1}T04:00:00Z`);
    const r = await GET(new Request("http://x/api/cron/notify")).finally(() => { Date.now = real; });
    must(r.ok, `run ${r.status}`);
    const n = await read(`users/${u.uid}/notifications/month-report-${m1}`);
    must(n.fields?.fullMessage && n.fields?.figures, "no report in the inbox");
    const p = pushes.filter((x) => x.token === `tok-${engine}`);
    must(p.length === 1 && !JSON.stringify(p[0]).includes("##"), `push wrong (${p.length})`);
    must(p[0].data.url === "/reports", "device tap must still open Reports");
  });

  const page = await open(390);
  await page.route("**/api/cron/notify**", async (route: any) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fulfill({ json: { ok: true } });
    const res = await POST(new Request("http://x/api/cron/notify", { method: "POST", headers: { authorization: req.headers()["authorization"] ?? "" } }));
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  await page.addInitScript(() => localStorage.setItem("dp-install-ask", JSON.stringify({ n: 3, at: Date.now() })));
  await login(page, u);

  await check("list: Today / Yesterday / Earlier, tap opens the notification, not the page", async () => {
    await page.goto(`${APP}/notifications`);
    for (const g of ["Today", "Yesterday", "Earlier"]) await page.locator(`section[aria-label="${g}"]`).waitFor({ timeout: 20000 });
    await shot(page, "list");
    await fits(page);
    await page.getByText("💰 Month so far").click();
    await page.waitForURL("**/notifications/old-plain");
    await page.getByRole("button", { name: "Open Reports" }).waitFor();
    must(!(await page.locator("article img, article dl").count()), "empty picture or numbers section on an old note");
    await shot(page, "detail-old");
    await page.waitForTimeout(600);
    must((await read(`users/${u.uid}/notifications/old-plain`)).fields.read.booleanValue === true, "not marked read");
  });
  await check("month report page: numbers, sections, button opens Reports only when tapped", async () => {
    await page.getByRole("button", { name: "Back to Notifications" }).last().click();
    await page.getByRole("tab", { name: "Insights" }).click();
    await page.getByText(/report is ready/).click();
    await page.getByRole("heading", { name: "What changed" }).waitFor();
    must((await page.locator("article dl > div").count()) >= 3, "figures missing");
    await fits(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${shots}/detail-report-${engine}.png`, fullPage: true });
    await page.getByRole("button", { name: "Open Reports" }).click();
    await page.waitForURL("**/reports");
    await page.goBack();
    await page.getByRole("button", { name: "Back to Notifications" }).first().click();
    await page.waitForURL(/tab=insights/);
  });
  await check("web links, picture, no HTML, no javascript: link", async () => {
    await page.goto(`${APP}/notifications/rich-web`);
    await page.getByRole("link", { name: "Read the guide" }).waitFor({ timeout: 15000 });
    must((await page.locator("article li img").count()) === 0 && !(await page.evaluate(() => (window as any).__xss)), "HTML was run");
    must((await page.locator('a[href^="javascript"]').count()) === 0, "unsafe link");
    await page.locator('article > img').waitFor();
    await fits(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${shots}/detail-rich-${engine}.png`, fullPage: true });
  });
  await check("delete from the page, then a missing note says so", async () => {
    await page.goto(`${APP}/notifications/old-noroute`);
    await page.getByText("An old note without a page.").waitFor({ timeout: 15000 });
    must(!(await page.locator('article a[href*="evil"]').count()), "a link in the short text (another member's words) must not be tappable");
    must(!(await page.locator("article button, article a").count()), "button without a destination");
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByText("Moved to Recycle Bin").waitFor();
    await page.goto(`${APP}/notifications/old-noroute`);
    await page.getByText("This notification is no longer here").waitFor({ timeout: 15000 });
  });
  await check("category popup: Other + own name fits at 360 and 390", async () => {
    await page.goto(`${APP}/add-expense?source=budget&isBudget=true&month=${m0}`);
    await page.locator('input[name="amount"]').first().fill("900");
    await page.locator('input[name="title"]').fill("Loan");
    for (const w of [390, 360, 282]) {
      await page.setViewportSize({ width: w, height: w === 282 ? 620 : 800 });
      if (!(await page.getByText("Select Category").count())) await page.getByRole("button", { name: /category/i }).or(page.getByText(/select category/i)).or(page.getByText("Food", { exact: true })).first().click();
      await page.locator('[role="dialog"]').getByRole("button", { name: "Other", exact: true }).click();
      await page.locator('input[name="customCategory"]').fill("Debt");
      await noOverflow(page, '[role="dialog"]');
      await page.getByRole("button", { name: "Confirm", exact: true }).scrollIntoViewIfNeeded();
      const box = await page.getByRole("button", { name: "Confirm", exact: true }).boundingBox();
      must(box && box.x + box.width <= w && box.y + box.height <= (w === 282 ? 620 : 800), "Confirm is cut off");
      await shot(page, `category-${w}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
  });
  await check("saving it past 80% of the budget: warning at once, once", async () => {
    await page.locator('button[type="submit"]').last().click();
    const id = `users/${u.uid}/notifications/budget-alert-${m0}-80`;
    for (let i = 0; i < 40 && !(await read(id)).fields; i++) await page.waitForTimeout(500);
    must((await read(id)).fields, "no budget warning");
    must(pushes.filter((x) => x.token === `tok-${engine}` && x.data.url === "/budget").length === 1, "not pushed exactly once");
    await page.waitForTimeout(800);
    must((await read(`users/${u.uid}/notifState/state`)).fields[`budget_${m0}`]?.integerValue === "80", "the server did not remember that it warned");
  });
  await check("settings: insight switches and quiet hours are saved for the server", async () => {
    await page.goto(`${APP}/settings?view=notifications`);
    const sw = page.getByRole("switch", { name: "Spending Alerts" });
    await sw.waitFor({ timeout: 15000 });
    await page.waitForFunction(() => !(document.querySelector('[role="switch"][aria-label="Spending Alerts"]') as HTMLButtonElement).disabled);
    await sw.click();
    await page.getByRole("switch", { name: "Quiet hours" }).click();
    await page.locator('input[type="time"]').first().waitFor();
    await fits(page);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${shots}/settings-${engine}.png`, fullPage: true });
    const f = (await read(`users/${u.uid}`)).fields.notificationPrefs.mapValue.fields;
    must(f.spendingAlerts.booleanValue === false && f.quietHours.mapValue.fields.enabled.booleanValue === true, "not saved");
  });
  await check("dark: report page", async () => {
    await page.evaluate(() => localStorage.setItem("expense-harmony-theme", "dark"));
    await page.goto(`${APP}/notifications/month-report-${m1}`);
    await page.getByRole("heading", { name: "What changed" }).waitFor({ timeout: 15000 });
    await shot(page, "detail-dark");
  });
  cleanup();
}
await browser.close();
process.exit(report() ? 1 : 0);
