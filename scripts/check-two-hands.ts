/**
 * Two Hands end to end (src/lib/games/two-hands.ts): two separate lines at
 * 60. For each bar, waits for the count-in to give way to the bar
 * (data-two-status="play"), reads each hand's notes from the page
 * (data-two-right / data-two-left, in beats) and taps them, right on J and
 * left on F. Three bars clean, then no taps: the run ends at 3 with a best
 * kept and the last bar marked. Then a run with the left hand silent ends
 * at 0, saying the left hand missed.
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

/** Plays `bars` bars (each hand's line, the left hand only if `left`), one after another. */
const play = (bars: number, left: boolean) =>
  page.evaluate(async (bars: number, left: boolean) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const status = () => document.querySelector("[data-two-status]")?.getAttribute("data-two-status");
    const words: string[] = [];
    for (let b = 0; b < bars; b++) {
      while (status() !== "count") {
        const w = document.querySelector("[data-count-in]")?.getAttribute("data-count-in");
        if (w && !words.includes(w)) words.push(w);
        await wait(2);
      }
      while (status() !== "play") {
        const w = document.querySelector("[data-count-in]")?.getAttribute("data-count-in");
        if (w && !words.includes(w)) words.push(w);
        await wait(2);
      }
      const t0 = performance.now();
      const paper = document.querySelector("[data-two-right]")!;
      const beats = (s: string | null) => (s ? s.split(",").map(Number) : []);
      const events: [number, string][] = [
        ...beats(paper.getAttribute("data-two-right")).map((o): [number, string] => [o * 1000, "j"]),
        ...(left ? beats(paper.getAttribute("data-two-left")).map((o): [number, string] => [o * 1000, "f"]) : []),
      ].sort((a, b) => a[0] - b[0]);
      for (const [at, key] of events) {
        while (performance.now() < t0 + at) await wait(1);
        window.dispatchEvent(new KeyboardEvent("keydown", { key }));
      }
    }
    return words;
  }, bars, left);

try {
  await page.goto(`${APP}/games/two-hands`, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.setItem("sr-two-hands", JSON.stringify({ level: 1, bpm: 60, guide: true })));
  await page.reload({ waitUntil: "networkidle2" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-setup.png`, fullPage: true });
  const r0 = await page.$eval("[data-two-right]", (el: Element) => el.getAttribute("data-two-right"));
  const l0 = await page.$eval("[data-two-right]", (el: Element) => el.getAttribute("data-two-left"));
  check(!!r0 && !!l0 && r0 !== l0, `the setup shows two different lines (${r0} / ${l0})`);
  await page.click("[data-two-start]");
  if (SHOTS) setTimeout(() => page.screenshot({ path: `${SHOTS}/two-count.png` }).catch(() => {}), 2200);
  if (SHOTS) setTimeout(() => page.screenshot({ path: `${SHOTS}/two-play.png` }).catch(() => {}), 6600);
  const words = await play(3, true);
  check(words.join(" ") === "1 2 Ready Go", `the count-in says 1, 2, Ready, Go (${words.join(" ")})`);
  await page.waitForSelector("[data-two-result]", { timeout: 12000 });
  const score = await page.$eval("[data-two-score]", (el: Element) => el.textContent?.trim());
  check(score === "3 bars", `three bars clean, then the run ends (${score})`);
  const marked = await page.evaluate(() => ({ miss: document.querySelectorAll(".th-miss").length, right: document.querySelectorAll(".th-right").length }));
  check(marked.miss > 0, `the last bar is marked (${marked.miss} missed, ${marked.right} played)`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-done.png`, fullPage: true });
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-game-best") ?? "{}")["two-hands"]?.label);
  check(best === "3 bars, eighths", `the best is kept (${best})`);

  await page.click("[data-two-start]");
  await play(1, false);
  await page.waitForSelector("[data-two-result]", { timeout: 12000 });
  const why = await page.$eval("[data-two-result]", (el: Element) => el.textContent ?? "");
  check(/0 bars/.test(why) && /left hand missed/.test(why), "the left hand silent ends the run at 0, saying so");
} finally {
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
