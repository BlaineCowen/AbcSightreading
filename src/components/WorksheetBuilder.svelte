<script lang="ts">
  /**
   * /worksheets: choose a level, a voice and how many, and print sight-reading
   * sheets (src/lib/worksheets.ts), with nothing, movable-do solfège or note
   * names under the notes. Each sheet's QR code opens the practice page at its
   * level; on screen each exercise also links to its own notes (exercise-link.ts).
   *
   * The sheets are laid out as letter pages here, not by the browser's print
   * flow, so every page gets the name line: each exercise is drawn once off
   * screen, measured, and packed onto pages by height.
   *
   * URL: ?family=uil&level=5&voice=4 Part Mixed&count=10&mode=progressive&under=solfege
   * &linkOrigin=https://abc-sightreading.com (the PDF script: QR codes for the
   * live site whatever server drew them); &tpt=1 adds the cover and the
   * cover the Teachers Pay Teachers PDFs carry, and &offer=1 the closing page
   * with the Educator code (src/lib/tpt.ts), which TpT's rules keep out of
   * what is listed there.
   */
  import { onMount, tick } from "svelte";
  import {
    COUNTS,
    FAMILIES,
    isCourse,
    levelsFor,
    practiceHref,
    validSpec,
    worksheetTitle,
    writeWorksheet,
    type WorksheetExercise,
    type WorksheetFamily,
    type WorksheetMode,
    type WorksheetSpec,
    type WorksheetCount,
    type UnderNotes,
    UNDER_LABEL,
  } from "../lib/worksheets";
  import { packExercise, exerciseFragment, PAGE_FOR } from "../lib/exercise-link";
  import { qrPath } from "../lib/qr";
  import { copyrightLine } from "../lib/copyright";
  import { TPT_CODE, TPT_DAYS } from "../lib/tpt";

  let family: WorksheetFamily = "nyssma";
  let level = 3;
  let voice = "treble";
  let count: WorksheetCount = 5;
  let mode: WorksheetMode = "top";
  /** What prints under the notes: nothing (a test), movable do, or note names (band). */
  let under: UnderNotes = "none";

  let linkOrigin = "";
  /** The TpT edition: a cover first and the offer last. */
  let tpt = false;
  /** The closing page with the Educator code (&offer=1). Off for TpT: its rules forbid steering buyers to another business. */
  let offer = false;
  let busy = false;
  let error = "";
  let title = "";

  type Block = { n: number; level: number; ex: WorksheetExercise; svg: string; height: number; url: string };
  let sheets: Block[][] = [];
  /** The set on the sheets, kept so changing what goes under the notes redraws the same notes. */
  let written: { ex: WorksheetExercise; level: number; url: string }[] = [];
  let measureEl: HTMLDivElement;
  /** The width the sheets have on screen: on a phone the letter pages shrink to fit (zoom, so nothing scrolls sideways). */
  let stackWidth = 816;
  $: zoom = Math.min(1, stackWidth / (8.5 * 96 + 16));

  /** Letter paper at 96 px an inch, 0.5 in margins: what a page holds below its header. */
  const PAGE_BODY_PX = 10 * 96 - 160; // header 120 px with its QR code, footer 15, a little spare
  /** An exercise's label line and the gap under it (.ws-label, .ws-ex margin). */
  const LABEL_PX = 20;
  const GAP_PX = 16;
  /** The music's column (.ws-music): the page's full 7.5 in. */
  const MUSIC_COLUMN_PX = 7.5 * 96;

  $: fam = FAMILIES[family];
  $: if (!fam.levels.some((l) => l.n === level)) level = fam.levels[fam.levels.length - 1].n;
  $: if (!fam.voices.some((v) => v.id === voice)) voice = fam.defaultVoice;
  $: if (!fam.under.includes(under)) under = "none";

  const setCount = (c: WorksheetCount) => (count = c);

  function spec(): WorksheetSpec {
    return { family, level, voice, count, mode };
  }

  function writeUrl() {
    const p = new URLSearchParams({ family, level: String(level), voice, count: String(count), mode, under });
    if (linkOrigin) p.set("linkOrigin", linkOrigin);
    if (tpt) p.set("tpt", "1");
    if (offer) p.set("offer", "1");
    history.replaceState(null, "", `${location.pathname}?${p}`);
  }

  /** Parts in an exercise: a choral score goes eight bars to a line, smaller, so two or three fit a page. */
  const partsIn = (abc: string) => (abc.match(/^V:/gm) ?? []).length;

  async function draw(abc: string): Promise<{ svg: string; height: number }> {
    const choral = partsIn(abc) > 1;
    /** Syllables or names under the notes need room between them, or eighths' run together. */
    const lyrics = /^w:/m.test(abc);
    const abcjs = await import("abcjs");
    const box = document.createElement("div");
    measureEl.appendChild(box);
    abcjs.renderAbc(box, abc, {
      // abcjs-note classes on the notes: scripts/check-worksheets.ts counts them.
      add_classes: true,
      paddingleft: 0,
      paddingright: 0,
      paddingtop: 0,
      paddingbottom: 0,
      // Drawn at this width, then shrunk to the column by its viewBox: wider means smaller notes.
      // A choral score with words under every part draws wider still, so its 8 bars keep to one line.
      staffwidth: choral ? (lyrics ? 1250 : 940) : 700,
      wrap: { minSpacing: lyrics ? (choral ? 1.25 : 1.6) : 1.0, maxSpacing: 2.7, preferredMeasuresPerLine: choral ? 8 : 4 },
    });
    const el = box.querySelector("svg");
    if (!el) throw new Error("abcjs drew nothing");
    const w = Number(el.getAttribute("width")) || el.getBoundingClientRect().width;
    const h = Number(el.getAttribute("height")) || el.getBoundingClientRect().height;
    if (!el.getAttribute("viewBox")) el.setAttribute("viewBox", `0 0 ${w} ${h}`);
    el.removeAttribute("width");
    el.removeAttribute("height");
    el.removeAttribute("style");
    const svg = el.outerHTML;
    const height = (h * MUSIC_COLUMN_PX) / w;
    box.remove();
    return { svg, height };
  }

  /** Greedy: as many exercises as fit, in order. */
  function paginate(blocks: Block[], heightOf: (b: Block) => number): Block[][] {
    const pages: Block[][] = [];
    let page: Block[] = [];
    let used = 0;
    for (const b of blocks) {
      const h = heightOf(b) + GAP_PX;
      if (page.length && used + h > PAGE_BODY_PX) {
        pages.push(page);
        page = [];
        used = 0;
      }
      page.push(b);
      used += h;
    }
    if (page.length) pages.push(page);
    return pages;
  }

  async function generate() {
    busy = true;
    error = "";
    writeUrl();
    await tick();
    try {
      const s = spec();
      title = worksheetTitle(s);
      const exercises = writeWorksheet(s);
      const levels = levelsFor(s);
      const origin = linkOrigin || location.origin;
      written = [];
      for (const [i, ex] of exercises.entries()) {
        written.push({ ex, level: levels[i], url: `${origin}${PAGE_FOR[ex.linked.kind]}${exerciseFragment(await packExercise(ex.linked))}` });
      }
      await layout();
    } catch (e) {
      error = "Those exercises could not be written this time. Press New sheets to try again.";
      console.error(e);
    } finally {
      busy = false;
    }
  }

  /** Draw the set with what goes under the notes now, and pack it onto pages. */
  async function layout() {
    const blocks: Block[] = [];
    for (const [i, w] of written.entries()) {
      const drawn = await draw(w.ex.abc[under]);
      blocks.push({ n: i + 1, level: w.level, ex: w.ex, url: w.url, svg: drawn.svg, height: Math.max(drawn.height, 120) });
    }
    sheets = paginate(blocks, (b) => b.height + LABEL_PX);
    drawnUnder = under;
  }
  let drawnUnder: UnderNotes = "none";
  async function setUnder(u: UnderNotes) {
    under = u;
    if (!written.length || drawnUnder === u) return;
    busy = true;
    writeUrl();
    try {
      await layout();
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    const q = new URLSearchParams(location.search);
    const fromUrl: Partial<WorksheetSpec> = {
      family: q.get("family") as WorksheetFamily,
      level: Number(q.get("level")),
      voice: q.get("voice") ?? undefined,
      count: Number(q.get("count")) as WorksheetCount,
      mode: q.get("mode") as WorksheetMode,
    };
    if (validSpec(fromUrl)) ({ family, level, voice, count, mode } = fromUrl);
    const u = q.get("under");
    if ((u === "solfege" || u === "names") && FAMILIES[family].under.includes(u)) under = u;
    const o = q.get("linkOrigin");
    if (o && /^https?:\/\/[^/]+$/.test(o)) linkOrigin = o;
    tpt = q.get("tpt") === "1";
    offer = q.get("offer") === "1";
    void generate();
  });

  /** A sheet's one QR code: the practice page at the sheet's highest level, writing new exercises. */
  function sheetPractice(page: Block[]) {
    const n = Math.max(...page.map((b) => b.level));
    const path = practiceHref(family, n, voice);
    const href = `${siteOrigin}${path}`;
    const label = FAMILIES[family].levels.find((l) => l.n === n)?.label ?? "";
    return { path, href, label, qr: qrPath(href) };
  }

  const keyName = (k: string) => (k.endsWith("m") ? `${k.slice(0, -1)} minor` : `${k} major`);
  $: lead = tpt ? 1 : 0;
  $: pagesTotal = lead + sheets.length + (offer ? 1 : 0);
  $: shown = { family, level, voice, count, mode };
  /** The cover's list: each level in the set and how many exercises at it. */
  $: inside = Object.entries(
    levelsFor(shown).reduce<Record<number, number>>((acc, n) => ({ ...acc, [n]: (acc[n] ?? 0) + 1 }), {})
  ).map(([n, k]) => ({ level: FAMILIES[family].levels.find((l) => l.n === Number(n))!, k }));
  $: siteOrigin = linkOrigin || (typeof location === "undefined" ? "" : location.origin);
  $: offerQr = qrPath(`${siteOrigin}/tpt`);
  const CONTEST: Record<WorksheetFamily, string> = { nyssma: "NYSSMA", tmea: "TMEA", uil: "the UIL", band: "", orchestra: "" };
</script>

<div class="ws-controls no-print sr-panel p-5 md:p-6 flex flex-col gap-4 max-w-3xl mx-auto mb-8" data-tour="worksheet-controls">
  <div class="grid gap-4 sm:grid-cols-2">
    <label class="flex flex-col gap-1">
      <span class="sr-label">Sight-reading for</span>
      <select class="sr-select-input" bind:value={family}>
        {#each Object.entries(FAMILIES) as [id, f]}<option value={id}>{f.name}</option>{/each}
      </select>
    </label>
    <label class="flex flex-col gap-1">
      <span class="sr-label">{mode === "progressive" ? "Up to" : fam.unit}</span>
      <select class="sr-select-input" bind:value={level}>
        {#each fam.levels as l}<option value={l.n}>{l.label}</option>{/each}
      </select>
    </label>
    <label class="flex flex-col gap-1">
      <span class="sr-label">{family === "uil" ? "Voicing" : family === "tmea" ? "Part" : isCourse(family) ? "Instrument" : "Clef"}</span>
      <select class="sr-select-input" bind:value={voice}>
        {#each fam.voices as v}<option value={v.id}>{v.label}</option>{/each}
      </select>
    </label>
    <fieldset class="flex flex-col gap-1">
      <legend class="sr-label">Exercises</legend>
      <div class="flex gap-2">
        {#each COUNTS as c}
          <button type="button" class="sr-tok" aria-pressed={count === c} class:sr-on={count === c} data-state={count === c ? "on" : "off"} on:click={() => setCount(c)}>{c}</button>
        {/each}
      </div>
    </fieldset>
  </div>
  <fieldset class="flex flex-col gap-1">
    <legend class="sr-label">Difficulty</legend>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="sr-tok" aria-pressed={mode === "top"} class:sr-on={mode === "top"} data-state={mode === "top" ? "on" : "off"} on:click={() => (mode = "top")}>All at this {fam.unit.toLowerCase()}</button>
      <button type="button" class="sr-tok" aria-pressed={mode === "progressive"} class:sr-on={mode === "progressive"} data-state={mode === "progressive" ? "on" : "off"} on:click={() => (mode = "progressive")}>Getting harder, from {fam.levels[0].label}</button>
    </div>
  </fieldset>
  <fieldset class="flex flex-col gap-1">
    <legend class="sr-label">Under the notes</legend>
    <div class="flex flex-wrap gap-2">
      {#each fam.under as u}
        <button type="button" class="sr-tok" aria-pressed={under === u} class:sr-on={under === u} data-state={under === u ? "on" : "off"} on:click={() => setUnder(u)} disabled={busy}>{UNDER_LABEL[u]}</button>
      {/each}
    </div>
  </fieldset>
  <p class="text-sm text-sr-muted">{fam.levels.find((l) => l.n === level)?.summary}</p>
  <div class="flex flex-wrap gap-3">
    <button type="button" class="sr-btn" on:click={generate} disabled={busy}>{busy ? "Writing..." : "New sheets"}</button>
    <button type="button" class="sr-btn sr-btn-go" on:click={() => window.print()} disabled={busy || !sheets.length}>Print {pagesTotal ? `${pagesTotal} pages` : ""}</button>
  </div>
  {#if error}<p class="sr-warn" role="alert">{error}</p>{/if}
  <p class="text-sm text-sr-muted">
    Every exercise is new each time you press New sheets. The QR code at the top of each sheet opens the practice page at that level, for as many more as your singers want.
  </p>
</div>

<div bind:this={measureEl} class="ws-measure" aria-hidden="true"></div>

<div class="ws-fit" bind:clientWidth={stackWidth}>
<div class="ws-stack" style:zoom={zoom < 1 ? zoom : null} aria-busy={busy} data-ready={!busy && sheets.length ? "1" : undefined}>
  {#if tpt && sheets.length}
    <section class="ws-page ws-cover" aria-label="Cover" data-page="cover">
      <div class="ws-cover-band">
        <div class="ws-cover-kicker">{family === "band" ? "Band" : family === "orchestra" ? "Orchestra" : "Choir"} sight-reading worksheets</div>
        <div class="ws-cover-title">{title}</div>
        <div class="ws-cover-sub">{count} exercises{under !== "none" ? ` · ${under === "solfege" ? "movable-do solfège" : "note names"} under the notes` : ""} · a QR code on each sheet for more practice</div>
      </div>
      <div class="ws-cover-cols">
        <div>
          <div class="ws-cover-h">What is inside</div>
          <ul>
            {#each inside as row}
              <li><b>{row.k} at {row.level.label}</b>: {row.level.summary}</li>
            {/each}
          </ul>
        </div>
        <div>
          <div class="ws-cover-h">How to use them</div>
          <ol>
            {#if isCourse(family)}
              <li>Print the sheets, one copy for each player, or one exercise for each player in a chair test.</li>
              <li>Give a minute to find the key, the meter and the first note, then play.</li>
            {:else}
              <li>Print the sheets, one copy for each singer.</li>
              <li>Give a minute to find do, the meter and the starting pitch, then sing on solfège.</li>
            {/if}
            <li>Scan the code at the top of a sheet for more exercises at that level on abcSightReading, free.</li>
          </ol>
        </div>
      </div>
      <div class="ws-cover-h">A page from the set</div>
      <div class="ws-cover-preview">
        <div class="ws-label"><b>1.</b> {sheets[0][0].ex.levelLabel} <span>· {keyName(sheets[0][0].ex.key)} · {sheets[0][0].ex.meter}</span></div>
        {@html sheets[0][0].svg}
      </div>
      <div class="ws-foot">
        {#if isCourse(family)}
          From abcSightReading's beginning {family === "band" ? "band" : "orchestra"} course, each instrument in its own written key.
        {:else}
          Written to {CONTEST[family]}'s published sight-reading criteria{family === "uil" ? " (keys, meters, rhythms and harmony), as 8-bar drills" : ""}; not affiliated with or endorsed by NYSSMA, TMEA or UIL.
        {/if}
        <br />{copyrightLine()} · For use with your own classes.
      </div>
    </section>
  {/if}
  {#each sheets as page, p}
    <section class="ws-page" aria-label={`Worksheet page ${p + 1}`} data-page="sheet">
      <div class="ws-head">
        <div class="ws-name">
          <span>Name <i></i></span><span>Date <i class="short"></i></span><span>Class <i class="short"></i></span>
        </div>
        <div class="ws-head-row">
          <div>
            <div class="ws-title">{title}</div>
            <div class="ws-sub">{isCourse(family) ? "Sight-read each exercise." : under === "names" ? "Sight-read each exercise." : "Sight-read each exercise on solfège (movable do)."}</div>
          </div>
          <a class="ws-sheet-qr" href={sheetPractice(page).href} target="_blank" rel="noopener" data-practice={sheetPractice(page).path}>
            <svg viewBox={`0 0 ${sheetPractice(page).qr.size} ${sheetPractice(page).qr.size}`} role="img" aria-label={`QR code: more ${sheetPractice(page).label} practice`} shape-rendering="crispEdges">
              <rect width={sheetPractice(page).qr.size} height={sheetPractice(page).qr.size} fill="#fff" />
              <path d={sheetPractice(page).qr.path} fill="#000" />
            </svg>
            <span>Scan for more<br />{sheetPractice(page).label}</span>
          </a>
        </div>
      </div>
      {#each page as b}
        <div class="ws-ex" data-abc={b.ex.abc[drawnUnder]} data-under={drawnUnder} data-href={b.url}>
          <div class="ws-music">
            <div class="ws-label"><b>{b.n}.</b> {b.ex.levelLabel} <span>· {keyName(b.ex.key)} · {b.ex.meter}</span>
              <a class="ws-open no-print" href={b.url} target="_blank" rel="noopener">Hear and practice this one</a>
            </div>
            {@html b.svg}
          </div>
        </div>
      {/each}
      <div class="ws-foot">Free sight-reading practice · page {lead + p + 1} of {pagesTotal} · {copyrightLine()}</div>
    </section>
  {/each}

  {#if offer && sheets.length}
    <section class="ws-page ws-cover" aria-label="More practice" data-page="offer">
      <div class="ws-cover-band">
        <div class="ws-cover-kicker">Thank you</div>
        <div class="ws-cover-title">Keep them reading</div>
        <div class="ws-cover-sub">The code on each sheet opens more practice at its level on abcSightReading.</div>
      </div>
      <div class="ws-offer">
        <div>
          <div class="ws-cover-h">New sheets, free, whenever you want them</div>
          <p>Print another set at any level and voicing, with fresh exercises and a QR code on each sheet, at abc-sightreading.com/worksheets.</p>
          <div class="ws-cover-h">A month of Educator, free</div>
          <p>Classes with join codes, student accounts with no email, assignments, practice time, and grading by singing. Use code <b>{TPT_CODE}</b> for {TPT_DAYS} days free at abc-sightreading.com/tpt.</p>
        </div>
        <div class="ws-qr big">
          <svg viewBox={`0 0 ${offerQr.size} ${offerQr.size}`} role="img" aria-label="QR code for the offer page" shape-rendering="crispEdges">
            <rect width={offerQr.size} height={offerQr.size} fill="#fff" />
            <path d={offerQr.path} fill="#000" />
          </svg>
          <span>Code {TPT_CODE}</span>
        </div>
      </div>
      <div class="ws-foot">{copyrightLine()}</div>
    </section>
  {/if}
</div>
</div>

<style>
  .ws-measure {
    position: absolute;
    left: -10000px;
    top: 0;
    width: 7.5in;
    visibility: hidden;
  }
  .ws-stack {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 24px;
  }
  /* The paper stays white in every theme, as the score does. */
  .ws-page {
    width: 8.5in;
    min-height: 11in;
    padding: 0.5in;
    box-sizing: border-box;
    background: #fff;
    color: #000;
    box-shadow: 0 2px 16px rgb(0 0 0 / 0.12);
    border-radius: 4px;
    display: flex;
    flex-direction: column;
    font-family: Nunito, system-ui, sans-serif;
  }
  .ws-head {
    border-bottom: 1.5px solid #000;
    padding-bottom: 8px;
    margin-bottom: 12px;
  }
  .ws-name {
    display: flex;
    gap: 18px;
    font-size: 13px;
    margin-bottom: 10px;
  }
  .ws-name span {
    display: flex;
    align-items: flex-end;
    gap: 6px;
    flex: 2;
  }
  .ws-name span:not(:first-child) {
    flex: 1;
  }
  .ws-name i {
    flex: 1;
    border-bottom: 1px solid #000;
    height: 1em;
  }
  .ws-head-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
  }
  .ws-sheet-qr {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    color: #000;
    text-decoration: none;
    font-size: 11px;
    line-height: 1.25;
  }
  .ws-sheet-qr svg {
    width: 0.85in;
    height: 0.85in;
  }
  .ws-open {
    margin-left: 8px;
    font-size: 12px;
    color: var(--sr-action-fg, #1d4ed8);
    text-decoration: underline;
  }
  .ws-title {
    font-family: Fredoka, Nunito, sans-serif;
    font-size: 20px;
    font-weight: 600;
  }
  .ws-sub {
    font-size: 12px;
  }
  .ws-ex {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 16px;
    break-inside: avoid;
  }
  .ws-music {
    width: 7.5in;
    flex: none;
  }
 .ws-music :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
  .ws-music :global(.abcjs-container) {
    width: 100% !important;
  }
  .ws-music.wide {
    width: auto;
    flex: 1;
  }
  .ws-label {
    font-size: 13px;
    margin-bottom: 2px;
  }
  .ws-label span {
    color: #333;
  }
  .ws-qr {
    flex: none;
    width: 1.15in;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    color: #000;
    text-decoration: none;
    font-size: 10px;
    padding-top: 14px;
  }
  .ws-qr svg {
    width: 1.15in;
    height: 1.15in;
  }
  .ws-foot {
    margin-top: auto;
    font-size: 10px;
    text-align: center;
    color: #333;
  }

  .ws-cover-band {
    background: #eef4ff;
    border-radius: 18px;
    padding: 0.45in 0.4in;
    margin-bottom: 0.3in;
  }
  .ws-cover-kicker {
    font-size: 13px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .ws-cover-title {
    font-family: Fredoka, Nunito, sans-serif;
    font-size: 34px;
    font-weight: 600;
    line-height: 1.15;
    margin: 6px 0;
  }
  .ws-cover-sub {
    font-size: 15px;
  }
  .ws-cover-cols {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.3in;
    font-size: 13px;
  }
  .ws-cover-h {
    font-family: Fredoka, Nunito, sans-serif;
    font-size: 17px;
    font-weight: 600;
    margin: 12px 0 4px;
  }
  .ws-cover ul,
  .ws-cover ol {
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .ws-cover ul {
    list-style: disc;
  }
  .ws-cover ol {
    list-style: decimal;
  }
  .ws-cover-preview {
    border: 1px solid #ccc;
    border-radius: 10px;
    padding: 10px;
  }
  .ws-cover-preview :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
  .ws-offer {
    display: flex;
    gap: 0.4in;
    align-items: flex-start;
    font-size: 14px;
  }
  .ws-qr.big,
  .ws-qr.big svg {
    width: 1.4in;
  }
  .ws-qr.big svg {
    height: 1.4in;
  }

  @media print {
    :global(body) {
      background: #fff !important;
    }
    :global(main) {
      padding: 0 !important;
      margin: 0 !important;
      max-width: none !important;
    }
    :global(.ws-intro) {
      display: none !important;
    }
    .ws-stack {
      display: block;
      zoom: 1 !important;
    }
    .ws-page {
      box-shadow: none;
      border-radius: 0;
      width: auto;
      min-height: 10in;
      height: 10in;
      padding: 0;
      overflow: hidden;
      break-after: page;
    }
    .ws-page:last-child {
      break-after: auto;
    }
  }
  @page {
    size: letter;
    margin: 0.5in;
  }
</style>
