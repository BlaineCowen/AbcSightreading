/**
 * Tempo Climb end to end (src/lib/games/tempo-climb.ts): names the notes
 * right on each beat for a while (the page says which comes next on
 * data-climb-next), checks the count and that the tempo climbed, then names
 * one wrong: the run ends, with the score and a best kept.
 *
 *   APP=http://localhost:4399 bun run scripts/check-tempo-climb.ts   (SHOTS=<dir>)
 */
import puppeteer from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4399";
const SHOTS = process.env.SHOTS ?? "";
const RIGHT = 10;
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
try {
  await page.goto(`${APP}/games/tempo-climb`, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.setItem("sr-tempo-climb", JSON.stringify({ setup: { clef: "treble", level: 1, speed: "medium", round: "storm", names: "letters" }, startBpm: 84 })));
  await page.reload({ waitUntil: "networkidle2" });
  await page.click("[data-climb-start]");
  await page.waitForSelector("[data-climb-paper] svg", { timeout: 10000 });
  // Name RIGHT notes, each as soon as it may be named (the beat before its own at most).
  const done = await page.evaluate(async (n: number) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let count = 0;
    while (count < n) {
      const next = document.querySelector("[data-climb-paper]")?.getAttribute("data-climb-next");
      const before = Number(document.querySelector("[data-climb-named]")?.textContent?.trim().split(" ")[0]);
      if (next) window.dispatchEvent(new KeyboardEvent("keydown", { key: next.toLowerCase() }));
      await wait(40);
      const after = Number(document.querySelector("[data-climb-named]")?.textContent?.trim().split(" ")[0]);
      if (after > before) count++;
      if (!document.querySelector("[data-climb-named]")) return count;
    }
    return count;
  }, RIGHT);
  check(done === RIGHT, `named ${RIGHT} notes in time (${done})`);
  const bpm = await page.$eval("[data-climb-bpm]", (el: Element) => Number(el.textContent?.replace(/\D/g, "")));
  check(bpm === 84 + 2 * RIGHT, `the tempo climbed to ${84 + 2 * RIGHT} (${bpm})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/climb-play.png` });
  // A wrong name: the first letter that is not the next note's.
  await page.evaluate(() => {
    const next = document.querySelector("[data-climb-paper]")?.getAttribute("data-climb-next");
    const wrong = [...document.querySelectorAll<HTMLButtonElement>("[data-letter]")].find((b) => b.dataset.letter !== next);
    wrong?.click();
  });
  await page.waitForSelector("[data-climb-result]", { timeout: 5000 });
  const score = await page.$eval("[data-climb-score]", (el: Element) => el.textContent?.trim());
  check(score === `${RIGHT} notes`, `a wrong name ends the run (${score})`);
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-game-best") ?? "{}")["tempo-climb"]?.score);
  check(best === RIGHT, `the best is kept (${best})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/climb-done.png` });
  // Waiting out a beat ends a run too.
  await page.click("[data-climb-result] button");
  await page.waitForSelector("[data-climb-result]", { timeout: 15000 });
  const why = await page.$eval("[data-climb-result]", (el: Element) => el.textContent ?? "");
  check(/Too late/.test(why), "a beat with no name ends the run");
} finally {
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
