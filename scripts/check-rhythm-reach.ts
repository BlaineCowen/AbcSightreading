/**
 * Can a short student play Tap the rhythm on a big smart board? (Blaine, 22
 * November 2026: "make sure the whole game can work with a short student on a
 * big smart board".) A child reaches the bottom of a wall board only, so
 * everything a round needs (Play, the Tap pad, Try again, New rhythm) must sit
 * in the screen's lowest fifth, at every size, in full screen too, and the
 * music must be on screen before Play. Touch taps throughout; nothing may
 * scroll sideways.
 *
 *   APP=http://localhost:4399 bun run scripts/check-rhythm-reach.ts
 */
import puppeteer from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4321";
const LAYOUTS: { w: number; h: number; full?: boolean; touch?: boolean; name: string }[] = [
  { w: 1920, h: 1080, touch: true, name: "smart board" },
  { w: 1920, h: 1080, touch: true, full: true, name: "smart board, full screen" },
  { w: 3840, h: 2160, touch: true, full: true, name: "4K board unscaled, full screen" },
  { w: 1366, h: 768, touch: true, name: "Chromebook" },
  { w: 820, h: 1180, touch: true, name: "iPad upright" },
  { w: 390, h: 844, touch: true, name: "phone" },
  { w: 844, h: 390, touch: true, name: "phone on its side" },
];
const LOW = 0.8;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
let failed = 0;
try {
  for (const L of LAYOUTS) {
    const page = await browser.newPage();
    await page.setViewport({ width: L.w, height: L.h, hasTouch: !!L.touch });
    await page.evaluateOnNewDocument(() => localStorage.setItem("sr-rhythm-lane", "still"));
    await page.goto(`${APP}/games/rhythm`, { waitUntil: "networkidle2" });
    const box = (sel: string) =>
      page.evaluate((s: string) => {
        const el = s.startsWith("text=") ? [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === s.slice(5)) : document.querySelector(s);
        const r = el?.getBoundingClientRect();
        return r && r.width ? { top: r.top / innerHeight, bottom: r.bottom / innerHeight, x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
      }, sel);
    const tap = async (sel: string) => {
      let b = await box(sel);
      if (b && (b.top < 0 || b.bottom > 1)) {
        await page.evaluate((s: string) => [...document.querySelectorAll("button")].find((x) => x.textContent!.trim() === s.slice(5))?.scrollIntoView({ block: "center" }), sel);
        b = await box(sel);
      }
      if (!b) throw new Error(`${sel} not found`);
      if (L.touch) await page.touchscreen.tap(b.x, b.y);
      else await page.mouse.click(b.x, b.y);
    };
    const low = async (phase: string, sels: Record<string, string>) => {
      for (const [k, sel] of Object.entries(sels)) {
        const b = await box(sel);
        const ok = !!b && b.top >= LOW && b.bottom <= 1.001;
        if (!ok) failed++;
        console.log(`${ok ? "ok  " : "FAIL"} ${L.name} ${L.w}x${L.h}, ${phase}: ${k} ${b ? `${(b.top * 100).toFixed(0)} to ${(b.bottom * 100).toFixed(0)}% down` : "not shown"}`);
      }
    };
    await page.click(`[data-bars="4"]`);
    await tap("text=New rhythm");
    await page.waitForSelector("[data-game-play]");
    await sleep(1200);
    if (L.full) {
      await page.click("[data-full-screen]");
      await sleep(1000);
    }
    await low("ready", { Play: "[data-game-play]", "New rhythm": "text=New rhythm" });
    const music = await box(".stage .abcjs-l0");
    if (!music || music.top < 0 || music.bottom > LOW) { failed++; console.log(`FAIL ${L.name}: the first line of music is not on screen above the buttons before Play`); }
    await tap("[data-game-play]");
    await sleep(3000);
    await low("round", { "Tap pad": ".tap-pad button" });
    const beatMs = 60000 / 84;
    for (let i = 0; i < 40 && !(await page.$("[data-solo-score]")); i++) {
      if (await box(".tap-pad button")) await tap(".tap-pad button");
      await sleep(beatMs);
    }
    await page.waitForSelector("[data-solo-score]", { timeout: 30000 });
    await sleep(1500);
    await low("result", { "Try again": "[data-game-play]", "New rhythm": "text=New rhythm" });
    const taps = await page.evaluate(() => document.querySelectorAll("[data-lane-tap]").length);
    if (!taps) { failed++; console.log(`FAIL ${L.name}: no taps marked on the bars`); }
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) { failed++; console.log(`FAIL ${L.name}: the page scrolls sideways`); }
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "Everything a round needs is in reach at the foot of every screen");
process.exit(failed ? 1 : 0);
