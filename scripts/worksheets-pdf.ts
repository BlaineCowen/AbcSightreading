/**
 * The Teachers Pay Teachers sets: each one printed from /worksheets (&tpt=1:
 * a cover, then ten exercises with nothing under the notes, a QR code on each
 * sheet) to a PDF, with four square thumbnails and the listing's text, all
 * checked first: each exercise's link holds its notes and no page runs off the
 * paper (scripts/worksheet-answer-check.ts). A set that fails a check is
 * written again, three tries, then reported and skipped. UNDER=solfege|names
 * prints those under the notes instead (and checks them).
 *
 *   bun run scripts/worksheets-pdf.ts       # APP=http://localhost:4321 OUT=marketing/tpt/out ONLY=uil-satb
 *
 * The QR codes point at ORIGIN (https://abc-sightreading.com), whatever server
 * draws the sheets; marketing/tpt/README.md says how they are listed.
 */
import { mkdirSync, writeFileSync } from "fs";
import puppeteer, { type Page } from "../marketing/ad/node_modules/puppeteer-core";
import { checkAnswerKey, checkLink } from "./worksheet-answer-check";
import { FAMILIES, isCourse, voiceLabel, worksheetTitle, type UnderNotes, type WorksheetFamily, type WorksheetSpec } from "../src/lib/worksheets";
import { TPT_CODE, TPT_DAYS } from "../src/lib/tpt";

const APP = process.env.APP ?? "http://localhost:4321";
const ORIGIN = process.env.ORIGIN ?? "https://abc-sightreading.com";
const OUT = process.env.OUT ?? "marketing/tpt/out";
const ONLY = process.env.ONLY;
/**
 * The closing page with the Educator code. Off by default: TpT's seller
 * guidelines forbid using TpT "to drive traffic to another website or
 * business" (help center, read 3 December 2026). The per-exercise QR codes are
 * supplemental free practice, which its QR guidance allows.
 */
const OFFER = process.env.OFFER === "1";
const UNDER = (["solfege", "names"].includes(process.env.UNDER ?? "") ? process.env.UNDER : "none") as UnderNotes;

type Product = { slug: string; spec: WorksheetSpec; grades: string };

/** Each voice or instrument twice: a climb through every level, and ten at the top level (a band's top step: chair tests). */
function products(): Product[] {
  const out: Product[] = [];
  const short: Record<string, string> = {
    treble: "treble", bass: "bass", Soprano: "soprano", Alto: "alto", Tenor: "tenor", Bass: "bass",
    ...Object.fromEntries([...FAMILIES.band.voices, ...FAMILIES.orchestra.voices].map((v) => [v.id, v.id.replace(/^(band|orch)-/, "")])),
    "2 Part Treble": "sa", "2 Part Tenor/Bass": "tb", "3 Part Treble": "ssa", "3 Part Mixed": "sab", "3 Part Tenor/Bass": "ttb", "4 Part Mixed": "satb",
  };
  const grades: Record<WorksheetFamily, string> = { nyssma: "4-12", tmea: "9-12", uil: "6-12", band: "5-8", orchestra: "5-8" };
  for (const [family, f] of Object.entries(FAMILIES) as [WorksheetFamily, (typeof FAMILIES)[WorksheetFamily]][]) {
    const top = f.levels[f.levels.length - 1].n;
    for (const v of f.voices) {
      for (const mode of ["progressive", "top"] as const) {
        out.push({
          slug: `${family}-${short[v.id]}-${f.unit.toLowerCase()}${mode === "top" ? `-${top}` : `s-${f.levels[0].n}-${top}`}`,
          spec: { family, level: top, voice: v.id, count: 10, mode },
          grades: grades[family],
        });
      }
    }
  }
  return out.filter((p) => !ONLY || p.slug.includes(ONLY));
}

/** The listing: title (TpT allows 80 characters), and a description in plain paragraphs. */
function listing(p: Product) {
  const f = FAMILIES[p.spec.family];
  const top = f.levels.find((l) => l.n === p.spec.level)!;
  const climb = p.spec.mode === "progressive";
  const band = isCourse(p.spec.family);
  const ensemble = p.spec.family === "orchestra" ? "Orchestra" : "Band";
  const instrument = voiceLabel(p.spec.family, p.spec.voice).replace(/ \(.*\)/, "");
  const who = { nyssma: "NYSSMA Voice", tmea: "TMEA All-State", uil: "UIL Choir", band: instrument, orchestra: instrument }[p.spec.family];
  const levels = climb ? `${f.unit}s ${f.levels[0].label.replace(`${f.unit} `, "")}-${top.label.replace(`${f.unit} `, "")}` : top.label;
  const title = (band
    ? `${instrument} Sight-Reading ${climb ? `Worksheets ${levels}` : "Chair Test Exercises"} | ${ensemble}`
    : `${who} Sight-Reading Worksheets ${levels} ${instrument}`).slice(0, 80);
  const contest = { nyssma: "NYSSMA's", tmea: "TMEA's", uil: "UIL's", band: "", orchestra: "" }[p.spec.family];
  const what = band
    ? `from a beginning ${ensemble.toLowerCase()} sequence, in the ${instrument.toLowerCase()}'s own written key${climb ? "" : ". Ready for chair tests: hand each player a different exercise"}`
    : `written to ${contest} published sight-reading criteria${p.spec.family === "uil" ? " (keys, meters, rhythms and harmony) as 8-bar drills" : ""}`;
  const description = [
    `${p.spec.count} printable sight-reading exercises for ${voiceLabel(p.spec.family, p.spec.voice)}, ${
      climb ? `getting harder from ${f.levels[0].label} to ${top.label}` : `all at ${top.label}`
    }, ${what}.`,
    `Each sheet has a QR code that opens free practice at its level on abcSightReading: new exercises to hear and ${band ? "play" : "sing"}, as many as students want.`,
    "Included: a cover with what is inside and how to use it, and the student sheets with name and date lines.",
    ...(OFFER ? [`Bonus: a code for ${TPT_DAYS} days of the abcSightReading Educator plan, free (classes, assignments and grading by singing).`] : []),
    ...(band ? [] : ["Not affiliated with or endorsed by NYSSMA, TMEA or UIL."]),
  ].join("\n\n");
  return { title, description, grades: p.grades, subject: band ? "Instrumental Music, Music" : "Vocal Music, Music", resourceType: "Worksheets, Printables", price: "Free" };
}

async function ready(page: Page) {
  await page.waitForSelector(".ws-stack[data-ready]", { timeout: 60_000 });
}

/** Every QR link opens its notes on ORIGIN's pages; every key line names its notes. */
async function problemsOn(page: Page): Promise<string[]> {
  // Pages are a fixed height only in print, where anything longer is cut off: measure them there.
  await page.emulateMediaType("print");
  const overflow = await page.evaluate(() => [...document.querySelectorAll(".ws-page")].some((p) => p.scrollHeight > p.clientHeight + 1));
  await page.emulateMediaType(null as any);
  const data = await page.evaluate(() => ({
    sheets: [...document.querySelectorAll('[data-page="sheet"] .ws-ex')].map((e) => [e.getAttribute("data-href") ?? "", e.getAttribute("data-abc") ?? ""]),
  }));
  const out: string[] = [];
  if (overflow) out.push("a page runs off the paper");
  for (const [i, [href, abc]] of data.sheets.entries()) for (const p of await checkLink(href, abc, ORIGIN)) out.push(`#${i + 1}: ${p}`);
  if (UNDER !== "none") data.sheets.forEach(([, abc], i) => checkAnswerKey(abc, UNDER as "solfege" | "names").forEach((p) => out.push(`#${i + 1}: ${p}`)));
  return out;
}

/** A page of the set, centred on a square card: TpT shows thumbnails square. */
async function thumbnail(browser: puppeteer.Browser, png: Buffer, caption: string, file: string) {
  const t = await browser.newPage();
  await t.setViewport({ width: 1000, height: 1000 });
  await t.setContent(`<!doctype html><html><body style="margin:0;width:1000px;height:1000px;background:#eef4ff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:Fredoka,Nunito,system-ui,sans-serif">
    <img src="data:image/png;base64,${png.toString("base64")}" style="height:840px;box-shadow:0 6px 30px rgb(0 0 0 / .18);background:#fff">
    <div style="font-size:30px;font-weight:600;color:#14213d">${caption}</div></body></html>`);
  await t.screenshot({ path: file, type: "png" });
  await t.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  defaultViewport: { width: 1100, height: 1000, deviceScaleFactor: 2 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));

const summary: string[] = [];
let failed = 0;
for (const p of products()) {
  const q = new URLSearchParams({ family: p.spec.family, level: String(p.spec.level), voice: p.spec.voice, count: String(p.spec.count), mode: p.spec.mode, under: FAMILIES[p.spec.family].under.includes(UNDER) ? UNDER : "none", tpt: "1", linkOrigin: ORIGIN, ...(OFFER ? { offer: "1" } : {}) });
  let problems: string[] = ["not drawn"];
  for (let attempt = 0; attempt < 3 && problems.length; attempt++) {
    await page.goto(`${APP}/worksheets?${q}`, { waitUntil: "networkidle2" });
    await ready(page);
    problems = await problemsOn(page);
  }
  if (problems.length) {
    failed++;
    console.log(`SKIPPED ${p.slug}: ${problems.slice(0, 5).join("; ")}`);
    continue;
  }
  // The site's fixed navbar and the form stay out of the screenshots, as they do in print.
  await page.addStyleTag({ content: "body > header, .ws-controls, .ws-intro, .ws-open, [data-feedback] button { display: none !important; }" });
  await page.pdf({ path: `${OUT}/${p.slug}.pdf`, format: "Letter", preferCSSPageSize: true, printBackground: true });
  const pages = await page.$$eval(".ws-page", (els) => els.length);
  const shot = async (sel: string) => Buffer.from(await (await page.$(sel))!.screenshot({ type: "png" }));
  const sheetPages = await page.$$('[data-page="sheet"]');
  /** A sheet page by its place in the set, negative from the end. */
  const sheetShot = async (i: number) => Buffer.from(await sheetPages[(i + sheetPages.length) % sheetPages.length].screenshot({ type: "png" }));
  await thumbnail(browser, await shot('[data-page="cover"]'), worksheetTitle(p.spec), `${OUT}/${p.slug}-1-cover.png`);
  await thumbnail(browser, await sheetShot(0), "Name line, QR code for more practice", `${OUT}/${p.slug}-2-sheet.png`);
  await thumbnail(browser, await sheetShot(-1), p.spec.mode === "progressive" ? `Up to ${FAMILIES[p.spec.family].levels.find((l) => l.n === p.spec.level)!.label}` : "Name and date on every page", `${OUT}/${p.slug}-3-last.png`);
  if (OFFER) await thumbnail(browser, await shot('[data-page="offer"]'), `Bonus: ${TPT_DAYS} days of Educator free`, `${OUT}/${p.slug}-4-offer.png`);
  else await thumbnail(browser, await sheetShot(Math.min(1, sheetPages.length - 1)), p.spec.mode === "progressive" ? "Getting harder, sheet by sheet" : `All ${p.spec.count} at the top level`, `${OUT}/${p.slug}-4-more.png`);
  const l = listing(p);
  writeFileSync(`${OUT}/${p.slug}.json`, JSON.stringify({ slug: p.slug, pages, ...l, ...(OFFER ? { code: TPT_CODE } : {}) }, null, 2));
  summary.push(`| ${p.slug} | ${l.title} | ${pages} | ${l.grades} |`);
  console.log(`${p.slug}: ${pages} pages`);
}
writeFileSync(
  `${OUT}/products.md`,
  ["| File | TpT title | Pages | Grades |", "|---|---|---|---|", ...summary].join("\n") + "\n"
);
await browser.close();
console.log(failed ? `${failed} sets skipped` : `${summary.length} sets written to ${OUT}`);
process.exit(failed ? 1 : 0);
