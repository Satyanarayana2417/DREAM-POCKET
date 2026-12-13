/**
 * QA only: Chat D screens (App permissions, Data & Privacy, About, licences, privacy policy) on
 * iPhone (WebKit) + Android (Chrome) at 390 and desktop 1440, light + dark. Checks no sideways
 * scroll, the dead "Data Usage" row is gone, About shows a version, privacy names reCAPTCHA (App Check key live since 2026-12-13).
 * The licences list itself is made at build time (/licenses.json), so dev shows its empty/error
 * state; the real list is checked on the live site.
 * Run: node --experimental-transform-types e2e/emu/chat-d.mts <playwright index.mjs> <shot dir> [engines] [widths]
 */
import fs from "node:fs";
import { APP, checker, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";

const [pwPath, shots, enginesArg, widthsArg] = process.argv.slice(2);
const engines = (enginesArg ?? "webkit,chromium").split(",") as ("webkit" | "chromium")[];
const widths = (widthsArg ?? "390,1440").split(",").map(Number);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
await resetEmulators();
const me = await person("Dina");
const { check, report } = checker();

const pages: [string, string, (page: any) => Promise<void>][] = [
  ["permissions", "/settings?view=privacy&subview=permissions", async (p) => {
    await p.getByText(/Camera/).first().waitFor({ timeout: 10000 });
    await p.getByText(/Microphone/).first().waitFor({ timeout: 5000 });
  }],
  ["data-privacy", "/settings?view=privacy&subview=data", async (p) => {
    await p.getByText("App permissions").first().waitFor({ timeout: 10000 });
    if (await p.getByText("Data Usage", { exact: true }).count()) throw new Error("old Data Usage row still shown");
  }],
  ["about", "/settings?view=about", async (p) => {
    await p.getByText(/\b\d+\.\d+\.\d+\b/).first().waitFor({ timeout: 10000 });
  }],
  ["licenses", "/settings?view=about&subview=licenses", async (p) => {
    await p.waitForTimeout(1500);
  }],
  ["privacy", "/privacy", async (p) => {
    await p.getByText(/App permissions|permissions/i).first().waitFor({ timeout: 10000 });
    const txt = await p.locator("body").innerText();
    if (!/recaptcha/i.test(txt)) throw new Error("privacy does not mention reCAPTCHA (App Check is on)");
  }],
];

for (const engine of engines) {
  const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
  for (const w of widths) for (const dark of [false, true]) {
    const ctx = await browser.newContext(deviceOpts(engine, w, dark));
    const page = await ctx.newPage();
    await login(page, me);
    for (const [name, path, verify] of pages) {
      const tag = `${engine}-${w}-${dark ? "dark" : "light"}-${name}`;
      await check(tag, async () => {
        await page.goto(`${APP}${path}`);
        await verify(page);
        await page.waitForTimeout(600);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) throw new Error(`page is ${over}px wider than the screen`);
        await page.screenshot({ path: `${shots}/${tag}.png` });
      });
    }
    await ctx.close();
  }
  await browser.close();
}
process.exit(report() ? 1 : 0);
