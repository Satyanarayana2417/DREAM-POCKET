/**
 * QA only: Chat K group screens (2026-12-13) on iPhone (WebKit) + Android (Chrome), 390 px, plus
 * dark 390 and desktop 1440 shots. /api/family-push is answered by the REAL handler
 * (api-under-test.mts) through page.route, so system messages, approvals and Exit run for real.
 * Flow: admin opens the invite sheet + QR -> a new person joins with ?via=qr -> chat shows "joined
 * using this group's QR code" -> admin taps it -> Send history -> chat shows "sent ... history" ->
 * admin turns "Add expenses" off -> member sees "Only admins can add expenses" -> member reports and
 * exits -> admin sees "left". "Admin" badge, no sideways scroll.
 * Needs: Firestore :8181 (repo rules loaded), Auth :9099, vite emu :8098.
 * Run: node --experimental-transform-types e2e/emu/chat-k.mts <playwright index.mjs> <shot dir> [engines]
 */
import fs from "node:fs";
import { APP, FS, PROJECT, checker, deviceOpts, loadPlaywright, login, passInstallGate, person, resetEmulators } from "./helpers.mts";
import { loadFamilyPush } from "./api-under-test.mts";
import QRCode from "qrcode";

const [pwPath, shots, enginesArg] = process.argv.slice(2);
const engines = (enginesArg ?? "webkit,chromium").split(",") as ("webkit" | "chromium")[];
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
// The group's QR code as a photo (what someone gets as a screenshot), for the scanner's "Choose photo".
const qrPhoto = `${shots}/invite-qr.png`;
await QRCode.toFile(qrPhoto, `${APP}/join/CodeGabcdefgh?via=qr`, { width: 600, margin: 3 });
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
const must = (c: unknown, m: string) => { if (!c) throw new Error(m); };

/** Real server handler behind the page's /api/family-push calls. */
async function wireApi(page: any) {
  await page.route("**/api/family-push", async (route: any) => {
    const req = route.request();
    const res = await POST(new Request("http://x/api/family-push", {
      method: "POST",
      headers: { authorization: req.headers()["authorization"] ?? "", "content-type": "application/json" },
      body: req.postData() ?? "{}",
    }));
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
}
const noSideScroll = async (page: any, where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  must(w <= 1, `${where}: page is ${w}px wider than the screen`);
};

for (const engine of engines) {
  await resetEmulators();
  const A = await person("Asha"); // admin
  const B = await person("Bala"); // member
  const C = await person("Chitra"); // joins with the QR code
  await put("families/G", { familyName: "Home", ownerId: A.uid, memberIds: [A.uid, B.uid], pendingMemberIds: [], inviteCode: "CodeGabcdefgh", createdAt: ts(30) });
  await put(`families/G/members/${A.uid}`, { userId: A.uid, role: "owner", status: "active", joinedAt: ts(30) });
  await put(`families/G/members/${B.uid}`, { userId: B.uid, role: "member", status: "active", joinedAt: ts(12) });
  await put("familyInviteLinks/CodeGabcdefgh", { familyId: "G", familyName: "Home", createdBy: A.uid, createdByName: "Asha", active: true, approve: false, createdAt: ts(30) });
  await put("families/G/expenses/x1", { familyId: "G", addedBy: B.uid, title: "Milk", amount: 60, category: "Food & Dining", date: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10), createdAt: ts(2), description: "", imageUrl: null, isBudgetExpense: false });

  const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
  const open = async (who: any, dark = false, width = 390) => {
    const ctx = await browser.newContext(deviceOpts(engine, width, dark));
    // The app's own theme setting wins over the system one, so dark runs set it directly.
    if (dark) await ctx.addInitScript(() => {
      localStorage.setItem("expense-harmony-theme", "dark");
      localStorage.setItem("dp-chat-theme", "grape");
    });
    const page = await ctx.newPage();
    await wireApi(page);
    await login(page, who);
    return { ctx, page };
  };
  const shot = async (page: any, name: string) => {
    await page.locator('[data-testid="launch-intro"]').waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700); // sheets and dialogs finish sliding in
    return page.screenshot({ path: `${shots}/${engine}-${name}.png` });
  };
  const tag = `${engine}`;

  const a = await open(A);
  const b = await open(B);
  const c = await open(C);
  failPages = { a: a.page, b: b.page, c: c.page };

  await check(`${tag}: admin sees the share icon, invite sheet and QR code`, async () => {
    await a.page.goto(`${APP}/family-budget/G`);
    await a.page.getByRole("button", { name: "Invite via link or QR code" }).first().click({ timeout: 40000 });
    await a.page.getByRole("button", { name: "QR code" }).click();
    await a.page.locator('img[alt^="QR code to join"]').waitFor({ timeout: 10000 });
    await shot(a.page, "1-invite-qr");
    await a.page.keyboard.press("Escape");
  });

  await check(`${tag}: a new person scans the QR from Invitations, joins and sees the message`, async () => {
    await c.page.goto(`${APP}/family-budget`);
    await c.page.getByRole("button", { name: /^Invitations/ }).click();
    await c.page.getByRole("button", { name: "Scan QR code" }).click();
    await c.page.getByText("Scan QR code").last().waitFor({ timeout: 10000 });
    await shot(c.page, "2a-scanner");
    const [chooser] = await Promise.all([c.page.waitForEvent("filechooser"), c.page.getByRole("button", { name: "Choose photo" }).click()]);
    await chooser.setFiles(qrPhoto);
    await c.page.waitForURL(/\/join\/CodeGabcdefgh\?via=qr/, { timeout: 20000 });
    await passInstallGate(c.page);
    await c.page.getByRole("button", { name: /^Join / }).click();
    await c.page.waitForURL(/\/family-budget\/G/, { timeout: 40000 });
    await c.page.getByText("You joined using this group's QR code").waitFor({ timeout: 40000 });
    await noSideScroll(c.page, "joiner chat");
    await shot(c.page, "2-joiner-chat");
  });

  await check(`${tag}: admin sees "joined using this group's QR code" and sends history`, async () => {
    await a.page.getByText("Chitra joined using this group's QR code").waitFor({ timeout: 40000 });
    await shot(a.page, "3-admin-chat-joined");
    await a.page.getByText("Chitra joined using this group's QR code").click();
    await a.page.getByRole("radio", { name: /All history/ }).click();
    await shot(a.page, "4-send-history-sheet");
    await a.page.getByRole("button", { name: "Send history" }).last().click();
    await a.page.getByText(/You sent Chitra message history that starts on/).waitFor({ timeout: 40000 });
    await a.page.getByRole("dialog").waitFor({ state: "hidden", timeout: 30000 }); // the sheet closes after sending
    await c.page.getByText(/sent you message history that starts on/).waitFor({ timeout: 40000 });
    await c.page.getByText("Milk").first().waitFor({ timeout: 40000 }); // the older expense is visible now
    await shot(c.page, "5-joiner-history");
  });

  await check(`${tag}: Group info shows the Admin badge and Exit / Report for everyone`, async () => {
    await b.page.goto(`${APP}/family-budget/G`);
    await b.page.locator("header").getByRole("button", { name: /Home/ }).first().click();
    await b.page.getByText("Admin", { exact: true }).first().waitFor({ timeout: 10000 });
    await b.page.getByRole("button", { name: "Exit group" }).waitFor();
    await b.page.getByRole("button", { name: "Report group" }).waitFor();
    must(!(await b.page.getByText("Group permissions").isVisible()), "member sees Group permissions");
    must(!(await b.page.getByText(/Clear group/i).count()), "Clear group is offered");
    await shot(b.page, "6-member-group-info");
    await b.page.keyboard.press("Escape");
  });

  await check(`${tag}: admin turns "Add expenses" off; member sees only-admins note`, async () => {
    await a.page.getByRole("button", { name: "More options" }).click();
    await a.page.getByRole("menuitem", { name: "Group permissions" }).click();
    await a.page.locator("#perm-sendExpenses").click();
    await a.page.waitForTimeout(1200);
    await shot(a.page, "7-permissions");
    await a.page.keyboard.press("Escape");
    await b.page.getByText(/can add expenses in this group/).waitFor({ timeout: 40000 });
    await shot(b.page, "8-member-only-admins");
  });

  await check(`${tag}: member reports the group, then exits; admin sees "Bala left"`, async () => {
    await b.page.getByRole("button", { name: "More options" }).click();
    await b.page.getByRole("menuitem", { name: "Report group" }).click();
    await b.page.getByRole("radio", { name: "Spam" }).click();
    await shot(b.page, "9-report");
    await b.page.getByRole("button", { name: "Report", exact: true }).click();
    await b.page.getByText(/The DreamPocket team will look at this group/).waitFor({ timeout: 30000 });
    await b.page.getByRole("button", { name: "More options" }).click();
    await b.page.getByRole("menuitem", { name: "Exit group" }).click();
    await shot(b.page, "10-exit-confirm");
    await b.page.getByRole("button", { name: "Exit group" }).click();
    await b.page.waitForURL((u: URL) => u.pathname === "/family-budget", { timeout: 40000 });
    await a.page.getByText("Bala left").waitFor({ timeout: 40000 });
  });

  await check(`${tag}: chat theme: one list (doodle + photo), kept after reload`, async () => {
    const bg = () => a.page.evaluate(() => getComputedStyle(document.querySelector("header")!.parentElement!).backgroundColor);
    await a.page.goto(`${APP}/family-budget/G`);
    await a.page.getByRole("button", { name: "More options" }).click();
    await a.page.getByRole("menuitem", { name: "Chat theme" }).click();
    must((await a.page.getByRole("tab").count()) === 0, "no Light/Dark tabs");
    await a.page.getByRole("radio", { name: "Sunset" }).click();
    await shot(a.page, "11a-theme-sheet");
    await a.page.keyboard.press("Escape");
    await a.page.waitForTimeout(500);
    await shot(a.page, "11c-theme-sunset");
    await a.page.getByRole("button", { name: "More options" }).click();
    await a.page.getByRole("menuitem", { name: "Chat theme" }).click();
    await a.page.getByRole("radio", { name: "Mint", exact: true }).click();
    await a.page.keyboard.press("Escape");
    await a.page.waitForTimeout(500);
    must((await bg()) === "rgb(220, 239, 228)", `light wallpaper ${await bg()}`);
    await a.page.reload();
    await a.page.getByText("Chitra joined using this group's QR code").waitFor({ timeout: 40000 });
    must((await bg()) === "rgb(220, 239, 228)", `after reload ${await bg()}`);
    await shot(a.page, "11b-theme-mint");
  });

  await check(`${tag}: dark 390 + desktop 1440 group screens`, async () => {
    for (const [dark, width, name] of [[true, 390, "dark-390"], [false, 1440, "light-1440"]] as const) {
      const v = await open(A, dark, width);
      failPages = { ...failPages, v: v.page };
      await v.page.goto(`${APP}/family-budget/G`);
      await v.page.getByText("Chitra joined using this group's QR code").waitFor({ timeout: 40000 });
      await noSideScroll(v.page, name);
      await shot(v.page, `11-chat-${name}`);
      await v.page.locator("header").getByRole("button", { name: /Home/ }).first().click();
      await v.page.getByText("Group permissions").first().waitFor({ timeout: 10000 });
      await shot(v.page, `12-info-${name}`);
      await v.page.getByText("Group permissions").first().click();
      await v.page.locator("#perm-sendExpenses").waitFor({ timeout: 10000 });
      await shot(v.page, `13-permissions-${name}`);
      await v.ctx.close();
    }
  });

  await browser.close();
}

cleanup();
report();
process.exit(0);
