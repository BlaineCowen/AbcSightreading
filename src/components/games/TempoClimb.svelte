<script lang="ts">
  /**
   * Tempo Climb (tempo-climb.ts has the rules and the why): an endless staff
   * sliding right to left through a "now" box, and a click; name each note
   * while it is in the box (CLIMB_SLACK of a beat each side of its beat).
   * Every right name, the tempo climbs; a wrong name or a missed beat
   * ends the run. Note Rain's notes, clefs, keys and names. Played on this
   * device; the best is kept in this browser (game-best.ts).
   */
  import { onDestroy, tick } from "svelte";
  import abcjs from "abcjs";
  import { Play, RotateCcw, Square } from "lucide-svelte";
  import GameLevels from "./GameLevels.svelte";
  import CountIn from "./CountIn.svelte";
  import { countWord } from "../../lib/games/count-in";
  import { audioToPage } from "../../lib/clap-listener";
  import StaffPicker from "./StaffPicker.svelte";
  import { gameAudio, loadClicks, bookClicks, playNote, preloadNotes } from "../../lib/games/game-audio";
  import {
    LETTERS, RAIN_KEYS, RAIN_LEVELS, abcOf, accOf, bumpWeight, checkRainSetup, keyLabel, letterName, letterOf, lettersOf, midiOf, nameOf, poolOf,
    type Letter, type RainKey, type RainSetup,
  } from "../../lib/games/note-rain";
  import { CLIMB_SLACK, CLIMB_TEMPOS, LINE_NOTES, answerable, beatPosAt, climbBpm, makeLine, missedAt } from "../../lib/games/tempo-climb";
  import { readBest, recordBest } from "../../lib/games/game-best";

  // ── Setup (Note Rain's shape, remembered in this browser) ───────────────
  const SETUP_KEY = "sr-tempo-climb";
  let { setup, startBpm } = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      return { setup: checkRainSetup(v?.setup), startBpm: CLIMB_TEMPOS.includes(v?.startBpm) ? (v.startBpm as number) : 50 };
    } catch {
      return { setup: checkRainSetup(null), startBpm: 50 };
    }
  })();
  $: try { localStorage.setItem(SETUP_KEY, JSON.stringify({ setup, startBpm })); } catch {}
  let customNotes: number[] = setup.level === 0 ? setup.notes ?? [] : RAIN_LEVELS[2]!.steps[setup.clef];
  $: levelCards = RAIN_LEVELS.map((l) => ({ name: l.name, detail: l.steps[setup.clef].length <= 5 ? l.steps[setup.clef].map((s) => letterOf(s)).join(" ") : `${l.steps[setup.clef].length} notes` }));
  $: problem = setup.level === 0 && new Set(customNotes.map(letterOf)).size < 2 ? "Choose at least two notes with different letter names." : null;
  function setLevel(i: number) {
    setup = i < 0 ? { ...setup, level: 0, notes: customNotes } : checkRainSetup({ ...setup, level: i + 1 });
  }
  function setCustom(notes: number[]) {
    customNotes = notes;
    setup = { ...setup, level: 0, notes };
  }
  function setClef(clef: "treble" | "bass") {
    if (clef === setup.clef) return;
    customNotes = RAIN_LEVELS[2]!.steps[clef];
    setup = checkRainSetup({ ...setup, clef, notes: setup.level === 0 ? customNotes : undefined });
  }
  function setKey(k: RainKey) {
    setup = checkRainSetup({ ...setup, key: k });
  }
  $: altered = LETTERS.filter((l) => accOf(l, setup.key) !== 0).map((l) => letterName(l, setup.key));

  // ── The run ─────────────────────────────────────────────────────────────
  let phase: "setup" | "play" | "done" = "setup";
  let round: RainSetup = setup;
  let letters: Letter[] = [];
  let steps: number[] = [];
  let beatAt: number[] = [];
  let named = 0;
  let cursor = -1;
  let bpmNow = 50;
  let raf = 0;
  let sounds: { stop(): void }[] = [];
  let weights: Record<number, number> = {};
  let endWhy = "";
  let missStep: number | null = null;
  let best = readBest("tempo-climb");
  let newBest = false;
  let paper: HTMLDivElement;
  let countIn: string | null = null;
  let flash: Letter | null = null;
  /** The note to name next, for the end-to-end check (scripts/check-tempo-climb.ts). */
  $: nextLetter = steps[named] === undefined ? "" : letterOf(steps[named]);

  let starting = false;
  async function start() {
    if (problem || starting) return;
    starting = true;
    round = setup;
    letters = lettersOf(round);
    const pool = poolOf(round);
    weights = {};
    steps = [...makeLine(pool, weights, null), ...makeLine(pool, weights, null)];
    named = 0;
    cursor = -1;
    beatAt = [];
    endWhy = "";
    missStep = null;
    newBest = false;
    bpmNow = startBpm;
    try {
      await loadClicks();
    } finally {
      starting = false;
    }
    void preloadNotes(pool.map((s) => midiOf(s, round.key)));
    phase = "play";
    await tick();
    const ctx = gameAudio();
    const beatSec = 60 / startBpm;
    const t0 = ctx.currentTime + 0.4;
    // A bar of count-in, then the first note's beat.
    sounds = [bookClicks({ start: t0, beats: 4, beatSec, beatsPerBar: 4, sound: "tick" })];
    beatAt = [t0 + 4 * beatSec];
    firstBeatSec = beatSec;
    drawStaff();
    raf = requestAnimationFrame(frame);
  }

  function frame(t: number = performance.now()) {
    if (phase !== "play") return;
    const now = gameAudio().currentTime;
    // Book the next beat a little ahead of the one sounding, at the tempo of now.
    const last = beatAt.length - 1;
    if (now >= beatAt[last]! - 0.12) {
      const beatSec = 60 / climbBpm(startBpm, named);
      sounds.push(bookClicks({ start: beatAt[last]!, beats: 1, beatSec, beatsPerBar: 4, sound: "tick", volume: 0.5 }));
      beatAt = [...beatAt, beatAt[last]! + beatSec];
      // Notes enough to fill the staff ahead, made as it goes.
      if (steps.length - beatAt.length < LINE_NOTES * 2) steps = [...steps, ...makeLine(poolOf(round), weights, steps[steps.length - 1] ?? null)];
    }
    // The cursor: the note whose beat is sounding.
    let c = -1;
    for (let i = 0; i < beatAt.length - 1; i++) if (now >= beatAt[i]!) c = i;
    cursor = c;
    countIn = countWord(t, toPage(beatAt[0]! - 4 * firstBeatSec), firstBeatSec * 1000);
    slide(t);
    // Judged on the page's clock, as the notes are drawn (what is heard), not the audio clock, which runs ahead by the output's latency.
    const miss = missedAt(beatAt.map(toPage), named, t, 60);
    if (miss !== null) return end(`Too late for ${nameOf(letterOf(steps[miss]!), round.names, round.key)}.`, steps[miss]!);
    raf = requestAnimationFrame(frame);
  }

  function answer(l: Letter) {
    if (phase !== "play") return;
    const i = answerable(beatAt.map(toPage), named, performance.now(), 60_000 / climbBpm(startBpm, named));
    if (i === null) return;
    const step = steps[i]!;
    flash = l;
    setTimeout(() => (flash = null), 120);
    if (letterOf(step) !== l) {
      weights[step] = bumpWeight(weights[step] ?? 1, false);
      return end(`That was ${nameOf(letterOf(step), round.names, round.key)}, not ${nameOf(l, round.names, round.key)}.`, step);
    }
    weights[step] = bumpWeight(weights[step] ?? 1, true);
    playNote(midiOf(step, round.key));
    named++;
    bpmNow = climbBpm(startBpm, named);
    mark(i, "tc-named");
  }

  function end(why: string, step: number) {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    resize?.disconnect();
    endWhy = why;
    missStep = step;
    mark(named, "tc-miss");
    phase = "done";
    newBest = recordBest("tempo-climb", named, `${named} ${named === 1 ? "note" : "notes"}`);
    best = readBest("tempo-climb");
  }
  function stop() {
    resize?.disconnect();
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    phase = "setup";
  }
  onDestroy(stop);

  // ── The endless staff ───────────────────────────────────────────────────
  // abcjs draws the clef, the key and an empty staff once, with every note of
  // the pool on it as a pattern (so heads, stems and ledger lines are abcjs's
  // own); the patterns come off the staff, and each note to read is a copy of
  // its pattern in a lane laid over the staff.
  //
  // Smooth at speed (Blaine, 15 December 2026: "when it goes really fast,
  // it's so hard to read the notes. The refresh rate is just so bad"): the
  // lane moves by a CSS transform on its own layer (the compositor's, not a
  // redrawn SVG), and its clock is the page's, which the frame callback gets
  // to the microsecond; the audio clock moves in steps of the sound card's
  // buffer, which read as judder. The two are tied once, at the start
  // (`audioToPage`), so the notes still cross on the clicks.
  //
  // The "now" box has a dotted line down its middle (Blaine: the note should
  // be "the middle of that box on the beat"), and is the window for naming
  // it: CLIMB_SLACK of a beat each side, under a note's width apart, so it
  // never holds two. A note may be named as it enters, crosses the line on
  // its beat, and is too late as it leaves.
  const SVGNS = "http://www.w3.org/2000/svg";
  /** Staff units between notes. */
  const SPACING = 64;
  /** Notes made ahead of the line. */
  const AHEAD = 14;
  let firstBeatSec = 1;
  let lineX = 0;
  let laneL = 0;
  let unitPx = 1;
  let lane: HTMLDivElement | null = null;
  let track: HTMLDivElement | null = null;
  let noteSvg: SVGSVGElement | null = null;
  let base = 0;
  let patterns = new Map<number, { el: SVGGElement; x: number }>();
  let shown = new Map<number, SVGGElement>();
  let reduce = false;
  let toPage: (sec: number) => number = (s) => s * 1000;
  let resize: ResizeObserver | null = null;

  function drawStaff() {
    if (!paper) return;
    reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    toPage = audioToPage(gameAudio());
    const pool = [...new Set(poolOf(round))].sort((a, b) => a - b);
    const width = Math.max(360, Math.min(720, paper.clientWidth / 1.15));
    const abc = `X:1\nL:1/8\n%%stretchlast 1\nK:${round.key} clef=${round.clef}\n${pool.map((s) => `${abcOf(s)}2`).join(" ")} x2`;
    abcjs.renderAbc(paper, abc, { responsive: "resize", staffwidth: width, add_classes: true, paddingtop: 12, paddingbottom: 12, paddingleft: 8, paddingright: 8 });
    const svg = paper.querySelector("svg");
    if (!svg) return;
    // The patterns: each pool note's group, and where abcjs put it.
    patterns = new Map();
    shown = new Map();
    const notes = [...svg.querySelectorAll<SVGGElement>(".abcjs-note")];
    const lefts = notes.map((n) => n.getBBox().x);
    notes.forEach((n, k) => {
      const step = pool[k];
      if (step === undefined) return;
      const b = n.getBBox();
      patterns.set(step, { el: n.cloneNode(true) as SVGGElement, x: b.x + b.width / 2 });
    });
    notes.forEach((n) => n.remove());
    svg.querySelectorAll(".abcjs-bar").forEach((b) => b.remove());
    // The lane starts after the clef and key.
    let after = 0;
    svg.querySelectorAll<SVGGraphicsElement>(".abcjs-clef, .abcjs-key-signature").forEach((el) => {
      const b = el.getBBox();
      after = Math.max(after, b.x + b.width);
    });
    const staff = svg.querySelector<SVGGraphicsElement>(".abcjs-staff");
    const sb = staff?.getBBox() ?? svg.getBBox();
    const right = sb.x + sb.width;
    laneL = Math.max(after + 6, Math.min(...lefts) - 4);
    lineX = laneL + SPACING * 1.1;
    // The box, and its line, drawn on the staff (still); the staff lines over it.
    const box = document.createElementNS(SVGNS, "rect");
    box.setAttribute("class", "tc-band");
    box.setAttribute("x", String(lineX - CLIMB_SLACK * SPACING));
    box.setAttribute("y", String(sb.y - 14));
    box.setAttribute("width", String(2 * CLIMB_SLACK * SPACING));
    box.setAttribute("height", String(sb.height + 28));
    box.setAttribute("rx", "12");
    const line = document.createElementNS(SVGNS, "line");
    line.setAttribute("class", "tc-line");
    line.setAttribute("x1", String(lineX));
    line.setAttribute("x2", String(lineX));
    line.setAttribute("y1", String(sb.y - 10));
    line.setAttribute("y2", String(sb.y + sb.height + 10));
    staff?.parentNode?.insertBefore(box, staff);
    staff?.parentNode?.insertBefore(line, staff);
    // The lane: an HTML box over the staff from laneL to its end, holding an
    // SVG of the notes in the same units, moved by a transform.
    const vb = svg.viewBox.baseVal;
    lane = document.createElement("div");
    lane.className = "tc-lane";
    track = document.createElement("div");
    track.className = "tc-track";
    noteSvg = document.createElementNS(SVGNS, "svg");
    const w = right - laneL + SPACING * 2;
    noteSvg.setAttribute("viewBox", `${laneL} ${vb.y} ${w} ${vb.height}`);
    noteSvg.setAttribute("class", "tc-notes");
    noteSvg.style.color = "inherit";
    track.appendChild(noteSvg);
    lane.appendChild(track);
    paper.appendChild(lane);
    const place = () => {
      if (!lane || !noteSvg) return;
      const r = svg.getBoundingClientRect();
      const pr = paper.getBoundingClientRect();
      unitPx = r.width / vb.width;
      lane.style.left = `${r.left - pr.left + (laneL - vb.x) * unitPx}px`;
      lane.style.top = `${r.top - pr.top}px`;
      lane.style.width = `${(right - laneL) * unitPx}px`;
      lane.style.height = `${r.height}px`;
      noteSvg.style.width = `${w * unitPx}px`;
      noteSvg.style.height = `${r.height}px`;
    };
    place();
    resize?.disconnect();
    resize = new ResizeObserver(place);
    resize.observe(paper);
    base = -999;
    slide(performance.now());
  }

  /**
   * Each frame, at the page time `t`: the lane to where the beat is. Notes
   * are placed in whole slots from `base` (re-placed only when a beat goes
   * by); the part of a slot between beats is the track's transform.
   */
  function slide(t: number) {
    if (!track || !noteSvg) return;
    const beatPage = beatAt.map(toPage);
    const raw = beatPosAt(beatPage, t, firstBeatSec * 1000);
    const pos = reduce ? Math.floor(raw) : raw;
    const b = Math.floor(pos);
    track.style.transform = `translate3d(${(-(pos - b) * SPACING * unitPx).toFixed(2)}px, 0, 0)`;
    const from = Math.max(0, b - 2);
    const to = Math.min(steps.length - 1, b + AHEAD);
    for (const [i, el] of shown) if (i < from) { el.remove(); shown.delete(i); }
    const moved = b !== base;
    base = b;
    for (let i = from; i <= to; i++) {
      let el = shown.get(i);
      const p = patterns.get(steps[i]!);
      if (!p) continue;
      if (!el) {
        el = p.el.cloneNode(true) as SVGGElement;
        if (i < named) el.classList.add("tc-named");
        noteSvg.appendChild(el);
        shown.set(i, el);
      } else if (!moved) continue;
      // On its beat (pos = i) its centre is on the line.
      el.setAttribute("transform", `translate(${(lineX + (i - b) * SPACING - p.x).toFixed(2)} 0)`);
    }
  }
  function mark(i: number, cls: string) {
    shown.get(i)?.classList.add(cls);
  }

  // ── Keys: 1 to n in the buttons' order; with letters, the letter itself ──
  function onKey(e: KeyboardEvent) {
    if (phase !== "play" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") return stop();
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= letters.length) {
      e.preventDefault();
      return answer(letters[n - 1]!);
    }
    const l = e.key.toUpperCase() as Letter;
    if (round.names === "letters" && letters.includes(l)) {
      e.preventDefault();
      answer(l);
    }
  }
  function onVisibility() {
    if (document.hidden && phase === "play") stop();
  }
</script>

<svelte:window on:keydown={onKey} />
<svelte:document on:visibilitychange={onVisibility} />

<div class="climb w-full flex flex-col gap-5" data-climb-game data-phase={phase}>
  {#if phase === "play"}
    <section class="sr-panel bg-sr-raise p-4 sm:p-6 flex flex-col gap-4">
      <div class="flex items-center justify-between text-sr-ink">
        <span class="font-display text-2xl font-bold" data-climb-named>{named} <span class="text-base font-normal text-sr-muted">{named === 1 ? "note" : "notes"}</span></span>
        <span class="tabular-nums font-bold text-sr-action" data-climb-bpm>♩ = {bpmNow}</span>
        <button class="sr-btn-quiet flex items-center gap-1.5" on:click={stop}><Square size={14} aria-hidden="true" />Stop</button>
      </div>
      <CountIn word={countIn} idle="Name each note as it crosses the dotted line." />
      <div class="paper" bind:this={paper} data-climb-paper data-climb-next={nextLetter}></div>
      <div class="answers" role="group" aria-label="Name the note" style="--n: {letters.length}">
        {#each letters as l, i}
          <button class="ans" class:pressed={flash === l} on:click={() => answer(l)} data-letter={l}>
            <span class="k" aria-hidden="true">{i + 1}</span>{nameOf(l, round.names, round.key)}
          </button>
        {/each}
      </div>
    </section>
  {:else}
    {#if phase === "done"}
      <section class="sr-panel bg-sr-raise p-6 text-center flex flex-col items-center gap-2" data-climb-result>
        <p class="sr-label">Run over</p>
        <p class="font-display text-5xl font-bold text-sr-ink" data-climb-score>{named} {named === 1 ? "note" : "notes"}</p>
        <p class="text-sr-ink-2">{endWhy} You reached ♩ = {bpmNow}.</p>
        {#if newBest}<p class="font-bold text-sr-mint-ink bg-sr-mint rounded-full px-4 py-1">New best!</p>
        {:else if best}<p class="text-sm text-sr-muted">Your best: {best.label}</p>{/if}
        <button class="sr-btn mt-3 flex items-center gap-1.5" on:click={start} disabled={!!problem}><RotateCcw size={16} aria-hidden="true" />Play again</button>
      </section>
    {/if}
    <p class="text-sr-ink-2 text-center">
      A note a beat: name each one as it crosses the dotted line, while it is in the blue box. Every right note, the tempo
      climbs. A wrong name or a late one ends the run.
    </p>
    <GameLevels game="tempo-climb" levels={levelCards} selected={setup.level - 1} on:select={(e) => setLevel(e.detail)}>
      <div slot="custom">
        <StaffPicker clef={setup.clef} chosen={customNotes} on:change={(e) => setCustom(e.detail)} />
        {#if problem}<p class="text-sm text-sr-danger" role="alert">{problem}</p>{/if}
      </div>
      <div class="game-opts" style="--game-label-w: 6.75rem">
        <div class="game-row" role="group" aria-label="Clef">
          <span class="game-row-label">Clef</span>
          <div class="game-row-choices">
            <button type="button" class="sr-tok" class:sr-on={setup.clef === "treble"} aria-pressed={setup.clef === "treble"} on:click={() => setClef("treble")}>Treble</button>
            <button type="button" class="sr-tok" class:sr-on={setup.clef === "bass"} aria-pressed={setup.clef === "bass"} on:click={() => setClef("bass")}>Bass</button>
          </div>
        </div>
        <div class="game-row" role="group" aria-label="Starting tempo">
          <span class="game-row-label">Start at</span>
          <div class="game-row-choices">
            {#each CLIMB_TEMPOS as t}
              <button type="button" class="sr-tok" class:sr-on={startBpm === t} aria-pressed={startBpm === t} on:click={() => (startBpm = t)}>♩ = {t}</button>
            {/each}
          </div>
        </div>
        <div class="game-row" role="group" aria-label="Answer with">
          <span class="game-row-label">Answer with</span>
          <div class="game-row-choices">
            <button type="button" class="sr-tok" class:sr-on={setup.names === "letters"} aria-pressed={setup.names === "letters"} on:click={() => (setup = { ...setup, names: "letters" })}>Letters</button>
            <button type="button" class="sr-tok" class:sr-on={setup.names === "solfege"} aria-pressed={setup.names === "solfege"} on:click={() => (setup = { ...setup, names: "solfege" })}>Solfège</button>
          </div>
        </div>
        <div class="game-row" role="group" aria-label="Key">
          <span class="game-row-label">Key</span>
          <div class="game-row-choices">
            {#each RAIN_KEYS as k}
              <button type="button" class="sr-tok" class:sr-on={(setup.key ?? "C") === k} aria-pressed={(setup.key ?? "C") === k} on:click={() => setKey(k)}>{keyLabel(k)}</button>
            {/each}
          </div>
          <p class="game-row-help">{setup.names === "solfege" ? `Movable do: ${keyLabel(setup.key ?? "C")} is do. ` : ""}{altered.length ? `Every ${altered.map((n) => n[0]).join(" and ")} is ${altered.join(" and ")}.` : "No sharps or flats."}</p>
        </div>
      </div>
    </GameLevels>
    {#if phase === "setup"}
      <button class="sr-btn game-start self-center flex items-center gap-2" on:click={start} disabled={!!problem} data-climb-start><Play size={18} aria-hidden="true" />Start</button>
      {#if best}<p class="text-sm text-sr-muted text-center">Your best: {best.label}</p>{/if}
    {/if}
  {/if}
</div>

<style>
  .paper {
    background: var(--sr-paper);
    border-radius: 20px;
    color: var(--sr-bar);
    padding: 0 8px;
    overflow: hidden;
    position: relative;
  }
  .paper :global(.tc-band) { fill: var(--sr-sky); stroke: none; }
  .paper :global(.tc-line) { stroke: var(--sr-action); stroke-width: 1.5; stroke-dasharray: 4 4; }
  .paper :global(.tc-lane) { position: absolute; overflow: hidden; pointer-events: none; }
  .paper :global(.tc-track) { will-change: transform; }
  .paper :global(.tc-notes) { display: block; overflow: visible; }
  .paper :global(.tc-named path) { fill: var(--sr-action); }
  .paper :global(.tc-miss path) { fill: var(--sr-danger); }
  .answers {
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: 8px;
  }
  .ans {
    position: relative;
    min-height: 64px;
    border-radius: 16px;
    background: var(--sr-sky);
    color: var(--sr-sky-ink);
    font-weight: 800;
    font-size: 1.25rem;
    box-shadow: 0 4px 0 var(--sr-sky-ink);
    transition: transform 60ms ease, box-shadow 60ms ease;
    touch-action: manipulation;
  }
  .ans.pressed,
  .ans:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 var(--sr-sky-ink);
  }
  .k {
    position: absolute;
    top: 4px;
    left: 8px;
    font-size: 11px;
    opacity: 0.6;
  }
  @media (prefers-reduced-motion: reduce) {
    .ans { transition: none; }
  }
</style>
