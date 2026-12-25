/**
 * QA only: Chat L (2026-12-22) on Android (Chrome) + iPhone (WebKit), 390 px, plus dark 390 and
 * desktop 1440 shots. /api/family-push is answered by the REAL handler (api-under-test.mts).
 * 1. Travel payer sees ONE "Total to pay" (all pending weeks added up) and one Pay button; week
 *    cards show only their pending amount. The "+" sheet marks every pending week paid at once.
 * 2. "online": the header shows who else has the chat open; Group info marks them online.
 * 3. Chat theme is the group's: the admin picks one, the member's chat changes too and both see
 *    "... changed the theme from Default to Mint"; a member without the permission can't pick.
 * 4. Header share icon: WhatsApp (wa.me) with a ready message + the chat link; the link opens the chat
 *    after login; people outside the group are told to ask for an invite.
 * Needs: Firestore :8181 (repo rules loaded), Auth :9099, vite emu :8098.
 * Run: node --experimental-transform-types e2e/emu/chat-l.mts <playwright index.mjs> <shot dir> [engines]
 */
import fs from "node:fs";
import { APP, FS, PROJECT, checker, deviceOpts, fillLogin, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";
import { loadFamilyPush } from "./api-under-test.mts";
import { collection, getDocs, query, where } from "firebase/firestore";

const [pwPath, shots, enginesArg] = process.argv.slice(2);
const engines = (enginesArg ?? "chromium,webkit").split(",") as ("webkit" | "chromium")[];
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
const { POST, realFetch, cleanup } = await loadFamilyPush();
let failPages: Record<string, any> = {};
let failN = 0;
const { check, report } = checker(async () => {
  failN++;
  for (const [k, pg] of Object.entries(failPages)) await pg.screenshot({ path: `${shots}/fail-${failN}-${k}.png` }).catch(() => {});
});

const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const toFs = (v: any): any =>
  v === null ? { nullValue: null }
  : v && typeof v === "object" && "$ts" in v ? { timestampValue: v.$ts }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toFs) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
const put = async (p: string, data: Record<string, any>) => {
  const r = await realFetch(`${DOCS}/${p}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: "Bearer owner" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)])) }),
  });
  if (!r.ok) throw new Error(`seed ${p} ${r.status}`);
};
const ts = (d: number) => ({ $ts: new Date(Date.now() - d * 86_400_000).toISOString() });
const dayISO = (d: number) => {
  const x = new Date(Date.now() - d * 86_400_000);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const must = (c: unknown, m: string) => { if (!c) throw new Error(m); };
// 1x1 png for the payment screenshot
const png = `${shots}/proof.png`;
fs.writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

async function wire(page: any) {
  await page.route("**/api/family-push", async (route: any) => {
    const req = route.request();
    const res = await POST(new Request("http://x/api/family-push", {
      method: "POST",
      headers: { authorization: req.headers()["authorization"] ?? "", "content-type": "application/json" },
      body: req.postData() ?? "{}",
    }));
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  await page.route("**/api.cloudinary.com/**", (route: any) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ secure_url: "https://res.cloudinary.com/demo/proof.png", public_id: "proof" }) }),
  );
  // Record wa.me opens instead of leaving the page.
  await page.addInitScript(() => {
    (window as any).__opened = [];
    window.open = ((u: string) => { (window as any).__opened.push(String(u)); return null; }) as any;
  });
}
const noSideScroll = async (page: any, where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  must(w <= 1, `${where}: page is ${w}px wider than the screen`);
};

for (const engine of engines) {
  await resetEmulators();
  const A = await person("Asha"); // admin
  const B = await person("Bala"); // travel payer
  const C = await person("Chitra"); // member
  await put("families/G", {
    familyName: "Trip",
    ownerId: A.uid,
    memberIds: [A.uid, B.uid, C.uid],
    pendingMemberIds: [],
    createdAt: ts(40),
    travel: { enabled: true, payerIds: [B.uid], enabledAt: ts(40).$ts, enabledBy: A.uid, upiId: "asha@okaxis" },
  });
  for (const [u, role] of [[A, "owner"], [B, "member"], [C, "member"]] as const)
    await put(`families/G/members/${u.uid}`, { userId: u.uid, role, status: "active", joinedAt: ts(40) });
  const exp = (id: string, by: string, title: string, amount: number, d: number) =>
    put(`families/G/expenses/${id}`, { familyId: "G", addedBy: by, title, amount, category: "Transportation", date: dayISO(d), createdAt: ts(d), description: "", imageUrl: null, isBudgetExpense: false, travel: true });
  await exp("e1", A.uid, "Bus to Vizag", 450, 15);
  await exp("e2", C.uid, "Auto", 120, 14);
  await exp("e3", A.uid, "Train", 800, 8);
  await exp("e4", C.uid, "Cab", 330, 1);
  const TOTAL = "₹1,700";

  const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true, ...(process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH } : {}) });
  const open = async (who: any, dark = false, width = 390) => {
    const ctx = await browser.newContext(deviceOpts(engine, width, dark));
    if (dark) await ctx.addInitScript(() => localStorage.setItem("expense-harmony-theme", "dark"));
    // The install sheet (2.10.0) opens by itself on phones; these checks are about the chat.
    await ctx.addInitScript(() => localStorage.setItem("dp-install-ask", JSON.stringify({ n: 3, at: Date.now() })));
    const page = await ctx.newPage();
    page.on("console", (m: any) => {
      if (m.type() === "error" || /Firestore/.test(m.text())) fs.appendFileSync(`${shots}/${engine}-console.log`, `${who.name}: ${m.text().slice(0, 400)}\n`);
    });
    await wire(page);
    await login(page, who);
    return { ctx, page };
  };
  const shot = async (page: any, name: string) => {
    await page.locator('[data-testid="launch-intro"]').waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700);
    return page.screenshot({ path: `${shots}/${engine}-${name}.png` });
  };
  const tag = engine;
  const a = await open(A);
  const b = await open(B);
  failPages = { a: a.page, b: b.page };

  await check(`${tag}: payer sees one Total to pay (${TOTAL}) and one Pay button`, async () => {
    await b.page.goto(`${APP}/family-budget/G`);
    await b.page.getByText("Total to pay").first().waitFor({ timeout: 40000 });
    await b.page.getByRole("link", { name: `Pay ${TOTAL}` }).waitFor({ timeout: 20000 });
    must((await b.page.getByRole("link", { name: /^Pay ₹/ }).count()) === 1, "more than one Pay button");
    must((await b.page.getByText("Pending · added to Total to pay").count()) === 3, "week cards don't show their pending amount");
    const href = await b.page.getByRole("link", { name: `Pay ${TOTAL}` }).getAttribute("href");
    must(href?.includes("am=1700.00") && href.includes("pa=asha%40okaxis"), `UPI link ${href}`);
    await noSideScroll(b.page, "payer chat");
    await shot(b.page, "1-payer-total");
  });

  await check(`${tag}: "+" sheet lists the 3 weeks + total, marks all paid at once`, async () => {
    await b.page.getByRole("button", { name: "Upload payment proof" }).click();
    await b.page.getByText(`Mark paid · ${TOTAL}`).waitFor({ timeout: 10000 });
    const [chooser] = await Promise.all([b.page.waitForEvent("filechooser"), b.page.getByText("Add payment screenshot").click()]);
    await chooser.setFiles(png);
    await shot(b.page, "2-proof-sheet");
    await b.page.getByRole("button", { name: `Mark paid · ${TOTAL}` }).click();
    await b.page.getByText("3 weeks marked as paid").waitFor({ timeout: 30000 });
    await b.page.getByRole("dialog").waitFor({ state: "hidden", timeout: 15000 });
    must((await b.page.getByText("Total to pay").count()) === 0, "total still shown after paying");
    await a.page.goto(`${APP}/family-budget/G`);
    await a.page.getByText(/paid by Bala/).first().waitFor({ timeout: 40000 });
    must((await a.page.getByText(/paid by Bala/).count()) === 3, "not every week shows paid");
    await shot(b.page, "3-payer-paid");
  });

  await check(`${tag}: header shows who is online; Group info marks them`, async () => {
    await a.page.locator("header").getByText("Bala online").waitFor({ timeout: 40000 });
    await b.page.locator("header").getByText("Asha online").waitFor({ timeout: 40000 });
    await shot(a.page, "4-online-header");
    await a.page.locator("header").getByRole("button", { name: /Trip/ }).first().click();
    await a.page.getByText("online", { exact: true }).first().waitFor({ timeout: 10000 });
    await shot(a.page, "5-online-info");
    await a.page.keyboard.press("Escape");
    await b.page.goto(`${APP}/family-budget`); // Bala leaves the chat
    await a.page.locator("header").getByText("Bala online").waitFor({ state: "detached", timeout: 80000 });
  });

  await check(`${tag}: admin's theme reaches the member, with the chat message`, async () => {
    const bg = (p: any) => p.evaluate(() => getComputedStyle(document.querySelector("header")!.parentElement!).backgroundColor);
    await b.page.goto(`${APP}/family-budget/G`);
    await b.page.getByText("Total").first().waitFor({ timeout: 40000 }).catch(() => {});
    await a.page.getByRole("button", { name: "More options" }).click();
    await a.page.getByRole("menuitem", { name: "Chat theme" }).click();
    await a.page.getByText("Everyone in the group sees the theme you pick").waitFor({ timeout: 10000 });
    await a.page.getByRole("radio", { name: "Mint", exact: true }).click();
    await a.page.keyboard.press("Escape");
    await a.page.getByText("You changed the theme from Default to Mint").waitFor({ timeout: 40000 });
    await b.page.getByText("Asha changed the theme from Default to Mint").waitFor({ timeout: 40000 });
    must((await bg(b.page)) === "rgb(220, 239, 228)", `member wallpaper ${await bg(b.page)}`);
    await shot(b.page, "6-member-theme-changed");
    await b.page.getByRole("button", { name: "More options" }).click();
    await b.page.getByRole("menuitem", { name: "Chat theme" }).click();
    await b.page.getByText("Only admins can change this group's theme.").waitFor({ timeout: 10000 });
    must(await b.page.getByRole("radio", { name: "Sunset" }).isDisabled(), "member can pick a theme");
    await shot(b.page, "7-member-theme-locked");
    await b.page.keyboard.press("Escape");
  });

  await check(`${tag}: share icon sends a ready message with the chat link`, async () => {
    await b.page.getByRole("button", { name: "Share chat on WhatsApp" }).click();
    const opened: string[] = await b.page.evaluate(() => (window as any).__opened);
    must(opened.length === 1 && opened[0]!.startsWith("https://wa.me/?text="), `opened ${opened}`);
    const text = decodeURIComponent(opened[0]!.split("text=")[1]!);
    must(text.includes('"Trip"') && text.endsWith(`${APP}/family-budget/G`) && !text.includes("Bus to Vizag"), `share text:\n${text}`);
    fs.writeFileSync(`${shots}/${engine}-share.txt`, text);
  });

  await check(`${tag}: the link, signed out: log in, then the chat opens`, async () => {
    const ctx = await browser.newContext(deviceOpts(engine, 390, false));
    await ctx.addInitScript(() => { try { sessionStorage.setItem("dp-intro-played", "1"); localStorage.setItem("dp-install-ask", JSON.stringify({ n: 3, at: Date.now() })); } catch {} });
    const page = await ctx.newPage();
    await page.goto(`${APP}/family-budget/G`);
    await page.waitForURL("**/login", { timeout: 20000 });
    await fillLogin(page, C);
    await page.waitForURL("**/family-budget/G", { timeout: 20000 });
    await page.getByText("Bus to Vizag").first().waitFor({ timeout: 20000 });
    await ctx.close();
  });

  await check(`${tag}: the link, not in the group: says to ask for an invite`, async () => {
    const D = await person(`Dev${engine}`);
    const d = await open(D);
    await d.page.goto(`${APP}/family-budget/G`);
    await d.page.getByText("Ask the group admin for an invite link.", { exact: false }).waitFor({ timeout: 20000 });
    must(!(await d.page.getByText("Bus to Vizag").count()), "non-member sees the chat");
    await shot(d.page, "9-not-member");
    await d.ctx.close();
  });

  await check(`${tag}: group form: Previous month + "Also add to my Home expenses"; members get one note`, async () => {
    const d = new Date();
    const prev = `${d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear()}-${String(d.getMonth() === 0 ? 12 : d.getMonth()).padStart(2, "0")}`;
    await a.page.goto(`${APP}/family-budget/G`);
    await a.page.getByRole("button", { name: "Add Travel Expense" }).click({ timeout: 40000 });
    await a.page.locator('input[name="amount"]').first().fill("640");
    await a.page.locator('input[name="title"]').fill("Hotel");
    await a.page.getByRole("button", { name: /^Previous month/ }).click();
    await a.page.getByRole("switch", { name: "Also add to my Home expenses" }).click();
    await shot(a.page, "9-group-form-month-home");
    await a.page.locator('button[type="submit"]').last().click();
    await a.page.getByText("Also added to your Home expenses").waitFor({ timeout: 20000 });
    const mine = (await getDocs(query(collection(A.db, "expenses"), where("userId", "==", A.uid)))).docs.map((x) => x.data() as any);
    const home = mine.find((e) => e.title === "Hotel");
    must(home && home.amount === 640 && home.date === dayISO(0) && home.budgetMonth === prev && home.isBudgetExpense === false, `home copy ${JSON.stringify(home)}`);
    const grp = (await getDocs(query(collection(A.db, "families/G/expenses"), where("title", "==", "Hotel")))).docs.map((x) => x.data() as any)[0];
    must(grp?.budgetMonth === prev && grp.travel === true, `group expense ${JSON.stringify(grp)}`);
    await a.page.waitForTimeout(17000); // the 15 s batch window
    const notes = await (await realFetch(`${DOCS}/users/${B.uid}/notifications`, { headers: { authorization: "Bearer owner" } })).json();
    const g = (notes.documents ?? []).filter((n: any) => n.name.includes("/gexp-"));
    must(g.length === 1, `Bala's group-expense notes: ${g.length}`);
  });

  await check(`${tag}: dark 390 + desktop 1440`, async () => {
    // a new pending expense so the total card shows again
    await exp("e5", C.uid, "Toll", 90, 0);
    for (const [dark, width, name] of [[true, 390, "dark-390"], [false, 1440, "light-1440"]] as const) {
      const v = await open(B, dark, width);
      failPages = { ...failPages, v: v.page };
      await v.page.goto(`${APP}/family-budget/G`);
      await v.page.getByRole("link", { name: /^Pay ₹/ }).waitFor({ timeout: 40000 });
      await noSideScroll(v.page, name);
      await shot(v.page, `8-chat-${name}`);
      await v.ctx.close();
    }
  });

  await browser.close();
}

cleanup();
report();
process.exit(0);
