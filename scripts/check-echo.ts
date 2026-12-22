/**
 * Rhythm Echo end to end (src/lib/games/echo.ts): the generator's answer is
 * replaced by bars of four quarter notes, so the check knows every note. It
 * taps each echo on the beat for a few bars (each must count), then stops
 * tapping: the run must end on that bar, the score and a best kept.
 *
 *   APP=http://localhost:4399 bun run scripts/check-echo.ts   (SHOTS=<dir> for screenshots)
 *
 * Any dev server: nothing is written to the database.
 */
import puppeteer from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4399";
const SHOTS = process.env.SHOTS ?? "";
const BARS = 3;
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const QUARTERS = `X:1
M:4/4
L:1/32
%%percmap B claves normal
V:U stem=up
K:C clef=perc stafflines=1
B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |B8 B8 B8 B8 |`;

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on("pageerror", (e: Error) => console.error("page error:", e.message));
await page.setRequestInterception(true);
page.on("request", (req: any) => {
  if (req.url().endsWith("/api/generate")) return req.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [QUARTERS] }) });
  req.continue();
});
try {
  await page.goto(`${APP}/games/echo`, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.setItem("sr-echo-game", JSON.stringify({ levelId: "sbs-01-rhythm", own: { meters: ["4/4"], rhythms: [] }, startBpm: 60 })));
  await page.reload({ waitUntil: "networkidle2" });
  await page.waitForSelector("[data-echo-start]");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/echo-setup.png`, fullPage: true });
  await page.click("[data-echo-start]");

  // Tap the echoes: on each switch to "Your turn", four taps a beat (1 s at 60) apart, from that moment.
  const tapped = await page.evaluate(async (bars: number) => {
    const status = () => document.querySelector("[data-echo-status]")?.getAttribute("data-echo-status");
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let done = 0;
    let last = status();
    while (done < bars) {
      await wait(4);
      const s = status();
      if (s === "echo" && last !== "echo") {
        const t0 = performance.now();
        for (let k = 0; k < 4; k++) {
          while (performance.now() < t0 + k * 1000) await wait(2);
          window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space" }));
        }
        done++;
      }
      last = s;
    }
    return done;
  }, BARS);
  check(tapped === BARS, `tapped ${BARS} echoes`);
  await sleep(1800);
  const count = await page.$eval("[data-echo-count]", (el: Element) => parseInt(el.textContent ?? "0"));
  check(count === BARS, `each echo counted (${count})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/echo-play.png`, fullPage: true });

  // Now no taps: the next echo ends the run.
  await page.waitForSelector("[data-echo-result]", { timeout: 12000 });
  const score = await page.$eval("[data-echo-score]", (el: Element) => el.textContent?.trim());
  check(score === `${BARS} bars`, `the run ends on the bar not echoed (${score})`);
  const why = await page.$eval("[data-echo-result]", (el: Element) => el.textContent ?? "");
  check(/missed/.test(why), "it says notes were missed");
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-game-best") ?? "{}").echo?.score);
  check(best === BARS, `the best is kept (${best})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/echo-done.png`, fullPage: true });
} finally {
  await browser.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
