/**
 * /worksheets end to end, on a running server (headless Chrome):
 *  - each set draws, packed onto letter pages, every page with its name line;
 *  - each sheet has one QR code, encoding the practice page at the sheet's
 *    highest level (redrawn here from the link), and each exercise's on-screen
 *    link opens the notes the sheet prints (scripts/worksheet-answer-check.ts);
 *  - solfège or note names under the notes are the notes' (worked out from the ABC);
 *  - a printed PDF has the pages the screen says, with no navbar or form;
 *  - two exercise links opened on the practice pages draw as many notes as the
 *    sheet, and a sheet's QR link opens its level there.
 *
 *   bun run scripts/check-worksheets.ts      # APP=http://localhost:4321
 */
import puppeteer, { type Page } from "../marketing/ad/node_modules/puppeteer-core";
import { checkAnswerKey, checkLink } from "./worksheet-answer-check";
import { qrPath } from "../src/lib/qr";
import { trackById } from "../src/lib/curriculum/tracks";

const APP = process.env.APP ?? "http://localhost:4321";
let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`FAIL: ${m}`);
};

const SPECS = [
  "family=nyssma&level=5&voice=treble&count=10&mode=progressive&under=solfege",
  "family=nyssma&level=5&voice=bass&count=5&mode=top&under=none",
  "family=tmea&level=4&voice=Tenor&count=10&mode=top&under=solfege",
  "family=tmea&level=4&voice=Alto&count=5&mode=progressive&under=names",
  "family=uil&level=5&voice=4 Part Mixed&count=10&mode=progressive&under=solfege",
  "family=uil&level=3&voice=3 Part Treble&count=5&mode=top&under=names",
  "family=uil&level=5&voice=2 Part Tenor/Bass&count=10&mode=top&under=none",
  "family=band&level=17&voice=band-trumpet&count=10&mode=progressive&under=names",
  "family=band&level=17&voice=band-alto-sax&count=5&mode=top&under=none",
  "family=band&level=12&voice=band-tuba&count=5&mode=top&under=names",
  "family=orchestra&level=17&voice=orch-viola&count=20&mode=progressive&under=names",
  "family=orchestra&level=17&voice=orch-cello&count=10&mode=top&under=none",
  "family=uil&level=5&voice=4 Part Mixed&count=40&mode=top&under=none",
];

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  defaultViewport: { width: 1280, height: 1000 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => fail(`page error: ${e.message}`));
await page.evaluateOnNewDocument(() => {
  try {
    for (const k of ["abc-welcome-v1", "abc-tour-unison-v1", "abc-tour-choral-v1"]) localStorage.setItem(k, "done");
  } catch {
    // about:blank has no storage
  }
});

async function ready(p: Page) {
  await p.waitForSelector(".ws-stack[data-ready]", { timeout: 60_000 });
}

const opened: { href: string; notes: number }[] = [];
const practiceLinks = new Set<string>();
for (const spec of SPECS) {
  await page.goto(`${APP}/worksheets?${spec}`, { waitUntil: "networkidle2" });
  const under = new URLSearchParams(spec).get("under") as "none" | "solfege" | "names";
  await ready(page);
  const count = Number(new URLSearchParams(spec).get("count"));
  // Pages are a fixed height only in print, where anything longer is cut off: measure them there.
  await page.emulateMediaType("print");
  const overflowing = await page.evaluate(() => [...document.querySelectorAll(".ws-page")].map((p) => p.scrollHeight > p.clientHeight + 1));
  await page.emulateMediaType(null as any);
  overflowing.forEach((o, i) => o && fail(`${spec}: printed page ${i + 1} runs off the paper`));
  const data = await page.evaluate(() => ({
    sheets: [...document.querySelectorAll('[data-page="sheet"]')].map((p) => ({
      named: !!p.querySelector(".ws-name"),
      codes: p.querySelectorAll(".ws-sheet-qr").length,
      practice: p.querySelector(".ws-sheet-qr")?.getAttribute("href") ?? "",
      practiceQr: p.querySelector(".ws-sheet-qr path")?.getAttribute("d") ?? "",
      ex: [...p.querySelectorAll(".ws-ex")].map((e) => ({
        abc: e.getAttribute("data-abc") ?? "",
        href: e.getAttribute("data-href") ?? "",
        notes: e.querySelectorAll(".ws-music .abcjs-note").length,
      })),
    })),
    under: [...document.querySelectorAll('[data-page="sheet"] .ws-ex')].map((e) => e.getAttribute("data-under") ?? ""),
  }));
  const exercises = data.sheets.flatMap((s) => s.ex);
  const label = spec.replace(/&/g, " ");
  if (exercises.length !== count) fail(`${label}: ${exercises.length} exercises, wanted ${count}`);
  if (data.under.some((u) => u !== under)) fail(`${label}: printed ${[...new Set(data.under)]} under the notes, wanted ${under}`);
  if (await page.$('[data-page="key"]')) fail(`${label}: an answer key page`);
  data.sheets.forEach((s, i) => {
    if (!s.named) fail(`${label}: page ${i + 1} has no name line`);
    if (s.codes !== 1) fail(`${label}: page ${i + 1} has ${s.codes} QR codes, wanted 1`);
    if (qrPath(s.practice).path !== s.practiceQr) fail(`${label}: page ${i + 1}'s QR code is not its link`);
    practiceLinks.add(s.practice);
  });
  for (const [i, e] of exercises.entries()) {
    for (const p of await checkLink(e.href, e.abc, APP)) fail(`${label} #${i + 1}: ${p}`);
    if (e.notes === 0) fail(`${label} #${i + 1}: no notes drawn`);
  }
  exercises.forEach((e, i) => {
    const lyric = /^w:/m.test(e.abc);
    if (under === "none" && lyric) fail(`${label} #${i + 1}: words under the notes`);
    if (under !== "none") for (const p of checkAnswerKey(e.abc, under)) fail(`${label} #${i + 1}: ${p}`);
  });
  // Print: every page on its own sheet of paper.
  const pdf = await page.pdf({ format: "Letter", preferCSSPageSize: true, printBackground: true });
  const pages = Math.max(0, ...[...Buffer.from(pdf).toString("latin1").matchAll(/\/Count (\d+)/g)].map((m) => Number(m[1])));
  const screen = await page.$$eval(".ws-page", (p) => p.length);
  if (pages !== screen) fail(`${label}: the PDF has ${pages} pages, the screen ${screen}`);
  const chrome = await page.evaluate(() => {
    const shown = (sel: string) => [...document.querySelectorAll(sel)].some((el) => getComputedStyle(el).display !== "none");
    return { nav: shown("header"), form: shown(".ws-controls") };
  });
  // Screen styles are on now; what print hides is checked under print media.
  await page.emulateMediaType("print");
  const printed = await page.evaluate(() => {
    const shown = (sel: string) => [...document.querySelectorAll(sel)].some((el) => getComputedStyle(el).display !== "none");
    return { nav: shown("body > header"), form: shown(".ws-controls"), footer: shown("body > footer"), bg: getComputedStyle(document.body).backgroundColor };
  });
  await page.emulateMediaType(null as any);
  if (!chrome.form) fail(`${label}: the form is hidden on screen`);
  if (printed.nav || printed.form || printed.footer) fail(`${label}: printed with ${JSON.stringify(printed)}`);
  if (!/255, 255, 255/.test(printed.bg)) fail(`${label}: printed background ${printed.bg}`);
  console.log(`${label}: ${exercises.length} exercises on ${data.sheets.length} pages, ${under} under the notes, PDF ${pages} pages`);
  opened.push({ href: exercises[0].href, notes: exercises[0].notes });
  if (spec.includes("uil")) opened.push({ href: exercises[exercises.length - 1].href, notes: exercises[exercises.length - 1].notes });
}

// The practice page, opened from a QR link, draws the same exercise.
for (const o of [opened[0], opened[2], opened[4], opened[opened.length - 1]]) {
  let notes = 0;
  // Twice at most: a dev server's first load of a practice page can fail its import while it compiles.
  for (let attempt = 0; attempt < 2 && !notes; attempt++) {
    await page.goto("about:blank");
    await page.goto(o.href, { waitUntil: "networkidle2" });
    notes = await page
      .waitForFunction(() => document.querySelectorAll("#paper .abcjs-note").length > 0, { timeout: 30_000 })
      .then(() => page.evaluate(() => document.querySelectorAll("#paper .abcjs-note").length))
      .catch(() => 0);
  }
  const path = new URL(o.href).pathname;
  if (notes !== o.notes) fail(`${path}: the practice page drew ${notes} notes, the sheet ${o.notes}`);
  else console.log(`${path}: opened the sheet's exercise (${notes} notes)`);
}

// A sheet's QR link opens the practice page on its level and voice, and writes an exercise there.
// Each in a fresh browser context: a signed-out visitor's 10 free exercises a month are counted in localStorage.
for (const href of practiceLinks) {
  const want = new URL(href);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.evaluateOnNewDocument(() => {
    for (const k of ["abc-welcome-v1", "abc-tour-unison-v1", "abc-tour-choral-v1"]) localStorage.setItem(k, "done");
  });
  await page.goto(href, { waitUntil: "networkidle2" });
  // A level link sets the page up; New exercise writes one (the Choral page's button waits for its worker).
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /New exercise/.test(b.textContent ?? "") && !(b as HTMLButtonElement).disabled), { timeout: 30_000 }).catch(() => {});
  await page.evaluate(() => ([...document.querySelectorAll("button")].find((b) => /New exercise/.test(b.textContent ?? "")) as HTMLButtonElement | undefined)?.click());
  const notes = await page
    .waitForFunction(() => document.querySelectorAll("#paper .abcjs-note").length > 0, { timeout: 30_000 })
    .then(() => page.evaluate(() => document.querySelectorAll("#paper .abcjs-note").length))
    .catch(() => 0);
  const text = await page.evaluate(() => document.body.innerText);
  const level = want.searchParams.get("uil") ?? want.searchParams.get("nyssma") ?? want.searchParams.get("tmea") ?? want.searchParams.get("track") ?? "";
  const shown =
    want.searchParams.get("uil") ? text.includes(`UIL Level ${level.replace("UIL ", "")}`)
    : want.searchParams.get("nyssma") ? /NYSSMA/.test(text) && text.includes(`Level ${["I", "II", "III", "IV", "V"][Number(level.replace(/\D/g, "")) - 1]}`)
    : want.searchParams.get("track") ? (() => {
        const t = trackById[level.replace(/-\d+$/, "")];
        return !!t && text.includes(`${t.name} ${Number(level.split("-").pop())} · Notes`);
      })()
    : /TMEA|All-State/.test(text);
  const staves = await page.evaluate(() => new Set([...document.querySelectorAll("#paper [class*='abcjs-v']")].map((e) => [...e.classList].find((c) => /^abcjs-v\d+$/.test(c)))).size);
  const voices = want.searchParams.get("voicing") ? ({ "4 Part Mixed": 4, "3 Part Mixed": 3, "3 Part Treble": 3, "3 Part Tenor/Bass": 3, "2 Part Treble": 2, "2 Part Tenor/Bass": 2 } as Record<string, number>)[want.searchParams.get("voicing")!] : 1;
  // A NYSSMA line lands in its clef's range: placed from the range's bottom (anchor), never in treble on a bass staff.
  const now = new URL(page.url()).searchParams;
  // A course step sets its instrument's clef (a tuba reads bass clef, an alto sax treble).
  const track = want.searchParams.get("track");
  if (track) {
    const clef = trackById[track.replace(/-\d+$/, "")]?.clef;
    if (now.get("clef") !== clef) fail(`${href}: opened in clef ${now.get("clef")}, wanted ${clef}`);
  }
  const nyssmaPlaced = !want.searchParams.get("nyssma") || (now.get("clef") === want.searchParams.get("clef") && now.get("anchor") === want.searchParams.get("range")?.split("-")[0]);
  if (!nyssmaPlaced) fail(`${href}: opened as clef ${now.get("clef")}, anchor ${now.get("anchor")}`);
  if (!notes) fail(`${href}: no exercise written`);
  else if (!shown) fail(`${href}: the page does not show the level`);
  else if (staves !== voices) fail(`${href}: ${staves} voices, wanted ${voices}`);
  else console.log(`${want.pathname}?${want.searchParams}: ${level}, ${voices} voice(s), ${notes} notes`);
  await context.close();
}

await browser.close();
console.log(failures ? `${failures} failures` : "all checks passed");
process.exit(failures ? 1 : 0);
