/**
 * The Live panel opens from the Teach menu, visible, with its code and QR,
 * and the page is not frozen behind an invisible pop-up (11 December 2026:
 * the panel sat inside the menu, which hides itself on a choice).
 *
 *   APP=http://localhost:4399 PAGE=unison|choral|ensemble bun run scripts/check-live-panel.ts
 *
 * Signs in as EMAIL (made on first run; give it Pro with COMP_EMAILS on a dev
 * server on a local database, as scripts/check-live.ts does), or without
 * EMAIL with the dev one-tap sign-in (DEV_SIGN_IN_EMAIL). Turns that
 * account's Live on for a moment and off again; it stops if Live is already
 * on (a class may be following it).
 */
import puppeteer from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4399";
const PAGE = process.env.PAGE ?? "unison";
const SHOTS = process.env.SHOTS ?? "";
/** A Pro account on a local database (COMP_EMAILS on that dev server); without it, the dev one-tap sign-in. */
const EMAIL = process.env.EMAIL ?? "";
const PASSWORD = process.env.PASSWORD ?? "LiveTest!2026pw";
const path = PAGE === "choral" ? "choral-sightreading" : PAGE === "ensemble" ? "ensemble-sightreading" : "sightreading";

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures++;
};

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on("pageerror", (e: Error) => console.error("page error:", e.message));
try {
  await page.goto(`${APP}/login`, { waitUntil: "networkidle2" });
  const signed = await page.evaluate(async (email: string, password: string) => {
    if (!email) return (await fetch("/api/dev/sign-in", { method: "POST" })).ok;
    const post = (path: string, body: object) =>
      fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let res = await post("/api/auth/sign-in/email", { email, password });
    if (!res.ok) res = await post("/api/auth/sign-up/email", { email, password, name: "Mr. Live" });
    return res.ok;
  }, EMAIL, PASSWORD);
  check(signed, `signed in (${EMAIL || "dev sign-in"})`);
  const before = await page.evaluate(async () => (await (await fetch("/api/live")).json())?.room);
  if (before?.live) {
    console.log(`Live is already on (${before.page}); leaving it alone.`);
    process.exit(2);
  }

  await page.goto(`${APP}/${path}`, { waitUntil: "networkidle2" });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /^(New exercise|Generate)/.test((x.textContent ?? "").trim()) && (x as HTMLElement).offsetParent);
    (b as HTMLButtonElement | undefined)?.click();
  });
  await page.waitForSelector(".focus-score svg .abcjs-note", { timeout: 60000 });
  // A first visit's welcome card: Skip.
  await new Promise((r) => setTimeout(r, 1500));
  await page.evaluate(() => {
    const skip = [...document.querySelectorAll("dialog[open] button")].find((b) => (b.textContent ?? "").trim() === "Skip");
    (skip as HTMLButtonElement | undefined)?.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  // The Teach pill, then its "Go live" row, clicked as a person would.
  const clickWhere = async (find: string) => {
    const there = await page.waitForFunction(find, { timeout: 15000 }).then(() => true).catch(() => false);
    if (!there) {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/live-panel-missing.png` });
      throw new Error(`not on the page: ${find}`);
    }
    const at = await page.evaluate(`(() => { const r = (${find}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.mouse.click((at as any).x, (at as any).y);
  };
  // The Ensemble page has a Live button of its own, no Teach menu.
  if (PAGE === "ensemble") await clickWhere(`document.querySelector("button.live-btn")`);
  else {
    await clickWhere(`[...document.querySelectorAll("button[aria-haspopup='menu']")].find((b) => (b.textContent ?? "").includes("Teach") && b.offsetParent)`);
    await clickWhere(`[...document.querySelectorAll("button.teach-item")].find((b) => (b.textContent ?? "").includes("Go live") && b.offsetParent)`);
  }
  await page.waitForSelector("[data-live-code]", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 800));

  const state = await page.evaluate(() => {
    const d = document.querySelector("dialog.sr-modal[aria-label='Live practice']") as HTMLDialogElement | null;
    const code = document.querySelector("[data-live-code]") as HTMLElement | null;
    const qr = d?.querySelector("svg[role='img']") as SVGElement | null;
    const r = qr?.getBoundingClientRect();
    return {
      open: !!d?.open,
      visible: !!d && d.checkVisibility() && !!code?.checkVisibility(),
      qr: r ? r.width > 100 && r.height > 100 : false,
      url: document.querySelector("[data-live-url]")?.textContent ?? "",
    };
  });
  check(state.open && state.visible, "the Live panel is open and visible");
  check(state.qr, "its QR code shows");
  check(/\/live\//.test(state.url), `it shows the link (${state.url})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/live-panel-${PAGE}.png` });

  // Hide it with a real click: the page must answer afterwards.
  const hide = await page.$("dialog.sr-modal button[aria-label='Hide']");
  await hide!.click();
  await new Promise((r) => setTimeout(r, 400));
  const gone = await page.evaluate(() => !document.querySelector("dialog.sr-modal[aria-label='Live practice']") && !document.querySelector("[inert]"));
  check(gone, "Hide closes it and nothing is left inert");
  // The Teach menu opens again and shows the room: the page is not frozen.
  if (PAGE === "ensemble") {
    await clickWhere(`document.querySelector("button.live-btn")`);
    check(await page.waitForSelector("[data-live-code]", { timeout: 5000 }).then(() => true).catch(() => false), "the Live button shows the code and QR again");
  } else {
  await clickWhere(`[...document.querySelectorAll("button[aria-haspopup='menu']")].find((b) => (b.textContent ?? "").includes("Teach") || (b.textContent ?? "").includes("Live"))`);
  const again = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button.teach-item")].find((x) => (x.textContent ?? "").includes("Live is on") && (x as HTMLElement).offsetParent) as HTMLButtonElement | undefined;
    return !!b;
  });
  check(again, "the Teach menu offers the code and QR again");
  }
} finally {
  // Live off again.
  const off = await page.evaluate(async () => {
    const r = (await (await fetch("/api/live")).json())?.room;
    if (r?.live) return (await fetch(`/api/live/${r.code}`, { method: "DELETE" })).status;
    return 0;
  });
  console.log(`Live turned off again (${off})`);
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
