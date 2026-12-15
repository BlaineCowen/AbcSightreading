/**
 * Two Hands end to end (src/lib/games/two-hands.ts): a two-line rhythm
 * exercise, one line per hand.
 *   1. A preset, 2 bars at 60: waits for the count-in (1, 2, Ready, Go) to
 *      give way to the music (data-two-status="play"), reads each hand's
 *      notes from the page (data-two-right / data-two-left, beats from the
 *      first) and taps them all, right on J and left on F: 100%, both bars
 *      clean, every note marked played, a best kept.
 *   2. Customize: the right hand halves only, the left eighths only, 8 bars:
 *      the exercise is exactly that.
 *   3. That exercise with the left hand silent: under 100%, the left hand's
 *      notes marked missed.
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

/** Plays the exercise on the page from its first beat (60 bpm); the left hand only if `left`. Returns the count-in words seen. */
const play = (left: boolean) =>
  page.evaluate(async (left: boolean) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const status = () => document.querySelector("[data-two-status]")?.getAttribute("data-two-status");
    const words: string[] = [];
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
    return words;
  }, left);
const attr = (name: string) => page.$eval("[data-two-right]", (el: Element, n: string) => el.getAttribute(n) ?? "", name);

try {
  await page.goto(`${APP}/games/two-hands`, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.setItem("sr-two-hands", JSON.stringify({ preset: 2, bars: 2, bpm: 60, guide: true })));
  await page.reload({ waitUntil: "networkidle2" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-setup.png`, fullPage: true });
  const r0 = await attr("data-two-right"), l0 = await attr("data-two-left");
  check(!!r0 && !!l0 && r0 !== l0, "the setup shows two different lines");

  await page.click("[data-two-start]");
  if (SHOTS) setTimeout(() => page.screenshot({ path: `${SHOTS}/two-count.png` }).catch(() => {}), 2300);
  if (SHOTS) setTimeout(() => page.screenshot({ path: `${SHOTS}/two-play.png` }).catch(() => {}), 5800);
  const words = await play(true);
  check(words.join(" ") === "1 2 Ready Go", `the count-in says 1, 2, Ready, Go (${words.join(" ")})`);
  await page.waitForSelector("[data-two-result]", { timeout: 15000 });
  const score = await page.$eval("[data-two-score]", (el: Element) => el.textContent?.trim());
  const text = await page.$eval("[data-two-result]", (el: Element) => el.textContent ?? "");
  check(score === "100%" && /2 of 2 bars clean/.test(text), `every note played: ${score}, ${text.match(/\d+ of \d+ bars clean/)?.[0]}`);
  const marked = await page.evaluate(() => ({ miss: document.querySelectorAll(".th-miss").length, right: document.querySelectorAll(".th-right").length }));
  const notes = r0.split(",").length + l0.split(",").length;
  check(marked.right === notes && marked.miss === 0, `every note marked played (${marked.right} of ${notes})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-done.png`, fullPage: true });
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-game-best") ?? "{}")["two-hands"]?.label);
  check(best === "100% of 2 bars", `the best is kept (${best})`);

  // Customize: right hand halves only, left hand eighths only, 8 bars.
  await page.click('[data-tab="customize"]');
  await page.waitForSelector("[data-cell]");
  await page.evaluate(() => {
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-cell]")) {
      const [hand, cell] = (b.dataset.cell ?? "").split("-");
      const want = (hand === "right" && cell === "half") || (hand === "left" && cell === "ee");
      if (want !== (b.getAttribute("aria-pressed") === "true")) b.click();
    }
  });
  await page.click('[data-bars="8"]');
  await new Promise((r) => setTimeout(r, 300));
  const r8 = await attr("data-two-right"), l8 = await attr("data-two-left");
  check(r8.split(",").length === 16 && l8.split(",").length === 64, `custom: halves over eighths, 8 bars (${r8.split(",").length} and ${l8.split(",").length} notes)`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/two-custom.png`, fullPage: true });

  await page.click('[data-bars="1"]');
  await new Promise((r) => setTimeout(r, 300));
  await page.click("[data-two-start]");
  await play(false);
  await page.waitForSelector("[data-two-result]", { timeout: 15000 });
  const s2 = await page.$eval("[data-two-score]", (el: Element) => el.textContent?.trim());
  const miss2 = await page.evaluate(() => document.querySelectorAll(".th-miss").length);
  check(s2 !== "100%" && miss2 === 8, `the left hand silent: ${s2}, its ${miss2} notes marked missed`);
} finally {
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
