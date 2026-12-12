/**
 * Two Hands end to end (src/lib/games/two-hands.ts): 3 against 2 at 60. The
 * right hand alone, tapped on its notes from the first beat, must be learnt
 * after HAND_GOAL clean beats; then both hands for 4 beats and stop tapping:
 * the run ends at 4, with a best kept.
 *
 *   APP=http://localhost:4399 bun run scripts/check-two-hands.ts   (SHOTS=<dir>)
 */
import puppeteer from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4399";
const SHOTS = process.env.SHOTS ?? "";
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures++;
};
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on("pageerror", (e: Error) => console.error("page error:", e.message));

/** From the switch to "Play", taps each hand's notes for `beats` beats of `beatMs`. */
const play = (hands: string, beats: number) =>
  page.evaluate(async (hands: string, beats: number) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    while (document.querySelector("[data-two-status]")?.getAttribute("data-two-status") !== "play") await wait(2);
    const t0 = performance.now();
    const beatMs = 1000;
    const events: [number, string][] = [];
    for (let b = 0; b < beats; b++) {
      if (hands !== "left") for (let k = 0; k < 3; k++) events.push([b * beatMs + (k * beatMs) / 3, "j"]);
      if (hands !== "right") for (let k = 0; k < 2; k++) events.push([b * beatMs + (k * beatMs) / 2, "f"]);
    }
    events.sort((a, b) => a[0] - b[0]);
    for (const [at, key] of events) {
      while (performance.now() < t0 + at) await wait(1);
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    }
  }, hands, beats);

try {
  await page.goto(`${APP}/games/two-hands`, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.setItem("sr-two-hands", JSON.stringify({ level: 1, hands: "right", bpm: 60, guide: true })));
  await page.reload({ waitUntil: "networkidle2" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-setup.png`, fullPage: true });
  await page.click("[data-two-start]");
  await play("right", 8);
  await page.waitForSelector("[data-two-result]", { timeout: 6000 });
  const learnt = await page.$eval("[data-two-result]", (el: Element) => el.textContent ?? "");
  check(/Learnt/.test(learnt) && /8 beats/.test(learnt), "the right hand alone is learnt after 8 clean beats");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-learnt.png`, fullPage: true });

  await page.click("[data-hands=both]");
  await page.click("[data-two-start]");
  if (SHOTS) setTimeout(() => page.screenshot({ path: `${SHOTS}/two-play.png` }).catch(() => {}), 5500);
  await play("both", 4);
  await page.waitForSelector("[data-two-result]", { timeout: 6000 });
  const score = await page.$eval("[data-two-score]", (el: Element) => el.textContent?.trim());
  check(score === "4 beats", `both hands: 4 clean beats, then the run ends (${score})`);
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-game-best") ?? "{}")["two-hands"]?.label);
  check(best === "4 beats of 3 against 2", `the best is kept (${best})`);
} finally {
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
