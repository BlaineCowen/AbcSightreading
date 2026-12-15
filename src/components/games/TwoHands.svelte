<script lang="ts">
  /**
   * Two Hands (two-hands.ts has the rules and the why): a two-line rhythm
   * exercise, the right hand's line on top (J, or the right pad), the left
   * hand's below (F, or the left pad). Each hand's rhythms are a preset or
   * chosen in Customize; 1 to 8 bars. Counted in once, "1, 2, Ready, Go"
   * (count-in.ts), then played straight through with the notes lighting as
   * they come; then each note is marked and the score is the notes right.
   * Taps during the count-in measure this device's lag. The best is kept in
   * this browser.
   */
  import { onDestroy, onMount, tick } from "svelte";
  import abcjs from "abcjs";
  import { Play, RotateCcw, Shuffle, Square } from "lucide-svelte";
  import CountIn from "./CountIn.svelte";
  import GameLevels from "./GameLevels.svelte";
  import { bookClicks, bookHits, gameAudio, loadClicks } from "../../lib/games/game-audio";
  import {
    BAR_BEATS, BAR_OPTIONS, CELLS, CELL_LABELS, CELL_NAMES, TWO_HANDS_TEMPOS, TWO_PRESETS, exerciseAbc, gradeExercise, handWindowMs, makeExercise, onsetsOf, playable,
    type CellName, type Exercise,
  } from "../../lib/games/two-hands";
  import { COUNT_BEATS, countWord } from "../../lib/games/count-in";
  import { countInLag } from "../../lib/games/game-lag";
  import { audioToPage } from "../../lib/clap-listener";
  import { readBest, recordBest } from "../../lib/games/game-best";
  import { tuner } from "../../lib/tuner/store";
  import whole from "../../assets/svgs/whole.svg?raw";
  import half from "../../assets/svgs/half.svg?raw";
  import quarter from "../../assets/svgs/quarter.svg?raw";
  import eighthEighth from "../../assets/svgs/eighthEighth.svg?raw";
  import eighthRestEighth from "../../assets/svgs/eighthRestEighth.svg?raw";
  import fourSixteenths from "../../assets/svgs/fourSixteenths.svg?raw";
  import eighthSixteenthSixteenth from "../../assets/svgs/eighthSixteenthSixteenth.svg?raw";
  import sixteenthSixteenthEighth from "../../assets/svgs/sixteenthSixteenthEighth.svg?raw";
  import dotEighthSixteenth from "../../assets/svgs/dotEighthSixteenth.svg?raw";
  import quarterRest from "../../assets/svgs/quarterRest.svg?raw";
  import halfRest from "../../assets/svgs/halfRest.svg?raw";

  /** Each cell's engraved icon (scripts/render-rhythm-icons.mjs); the triplet has none, so it is written. */
  const ICONS: Partial<Record<CellName, string>> = {
    whole, half, q: quarter, ee: eighthEighth, re: eighthRestEighth, ssss: fourSixteenths, ess: eighthSixteenthSixteenth,
    sse: sixteenthSixteenthEighth, dotted: dotEighthSixteenth, rest: quarterRest, halfRest,
  };

  // ── Setup, remembered in this browser ───────────────────────────────────
  const SETUP_KEY = "sr-two-hands";
  const cellsOk = (v: unknown, fallback: CellName[]): CellName[] => {
    const list = Array.isArray(v) ? (v.filter((c) => (CELL_NAMES as string[]).includes(c)) as CellName[]) : [];
    return playable(list) ? list : fallback;
  };
  let { preset, right, left, bars, bpm, guide } = (() => {
    const p0 = TWO_PRESETS[0]!;
    const fallback = { preset: 0, right: p0.right, left: p0.left, bars: 4, bpm: 60, guide: false };
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      if (!v) return fallback;
      const preset = Number.isInteger(v.preset) && v.preset >= -1 && v.preset < TWO_PRESETS.length ? (v.preset as number) : 0;
      const p = TWO_PRESETS[preset];
      return {
        preset,
        right: p ? p.right : cellsOk(v.right, p0.right),
        left: p ? p.left : cellsOk(v.left, p0.left),
        bars: BAR_OPTIONS.includes(v.bars) ? (v.bars as number) : fallback.bars,
        bpm: TWO_HANDS_TEMPOS.includes(v.bpm) ? (v.bpm as number) : fallback.bpm,
        guide: v.guide === true,
      };
    } catch {
      return fallback;
    }
  })();
  $: try { localStorage.setItem(SETUP_KEY, JSON.stringify({ preset, right, left, bars, bpm, guide })); } catch {}
  $: levelCards = TWO_PRESETS.map((p) => ({ name: p.name, detail: p.detail }));
  function pickPreset(i: number) {
    preset = i;
    const p = TWO_PRESETS[i];
    if (p) {
      right = p.right;
      left = p.left;
    }
  }
  const HAND_ROWS: { hand: "right" | "left"; label: string }[] = [{ hand: "right", label: "Right hand" }, { hand: "left", label: "Left hand" }];
  function toggle(hand: "right" | "left", c: CellName) {
    const now = hand === "right" ? right : left;
    const next = now.includes(c) ? now.filter((x) => x !== c) : [...now, c];
    if (hand === "right") right = next;
    else left = next;
  }
  $: problem = !playable(right) ? "Choose a rhythm with a note for the right hand." : !playable(left) ? "Choose a rhythm with a note for the left hand." : null;

  // ── The exercise ────────────────────────────────────────────────────────
  let exercise: Exercise = makeExercise(right, left, bars);
  /** What the shown exercise was made from: a new one only when that changes (never while one is played). */
  let madeFrom = `${right.join()}/${left.join()}/${bars}`;
  $: remake(right, left, bars);
  function remake(r: CellName[], l: CellName[], n: number) {
    const key = `${r.join()}/${l.join()}/${n}`;
    if (key === madeFrom || phase === "play" || !playable(r) || !playable(l)) return;
    madeFrom = key;
    exercise = makeExercise(r, l, n);
    marks = null;
    phase = "setup";
  }
  function another() {
    if (problem) return;
    exercise = makeExercise(right, left, bars);
    marks = null;
    phase = "setup";
  }

  let phase: "setup" | "play" | "done" = "setup";
  let beatSec = 1;
  let t0 = 0;
  let raf = 0;
  let sounds: { stop(): void }[] = [];
  let taps: { t: number; hand: "left" | "right" }[] = [];
  let lagMs = 0;
  let toPage: (sec: number) => number = (s) => s * 1000;
  let word: string | null = null;
  let counting = true;
  let starting = false;
  let result: ReturnType<typeof gradeExercise> | null = null;
  let best = readBest("two-hands");
  let newBest = false;
  let down: { left: boolean; right: boolean } = { left: false, right: false };
  let paper: HTMLDivElement;
  let marks: { right: boolean[]; left: boolean[] } | null = null;
  /** The notes on the page, each voice in order (the cursor and the marks). */
  let noteEls: { right: Element[]; left: Element[] } = { right: [], left: [] };
  let lit = { right: -1, left: -1 };

  const firstBeat = () => t0 + COUNT_BEATS * beatSec;
  const endAt = () => firstBeat() + exercise.bars * BAR_BEATS * beatSec;

  let width = 600;
  $: perLine = width < 560 ? 2 : 4;
  onMount(() => draw());
  $: if (paper) draw(exercise, perLine, marks);
  function draw(..._deps: unknown[]) {
    if (!paper) return;
    width = paper.clientWidth || width;
    abcjs.renderAbc(paper, exerciseAbc(exercise, perLine), { responsive: "resize", staffwidth: Math.max(300, Math.min(760, width / 1.05)), add_classes: true, paddingtop: 6, paddingbottom: 0 });
    noteEls = { right: [...paper.querySelectorAll(".abcjs-note.abcjs-v0")], left: [...paper.querySelectorAll(".abcjs-note.abcjs-v1")] };
    lit = { right: -1, left: -1 };
    if (!marks) return;
    for (const h of ["right", "left"] as const) noteEls[h].forEach((n, k) => n.classList.add(marks?.[h][k] ? "th-right" : "th-miss"));
  }

  async function start() {
    if (problem || starting) return;
    starting = true;
    try {
      await loadClicks();
    } finally {
      starting = false;
    }
    beatSec = 60 / bpm;
    lagMs = $tuner.tapLatencyMs ?? 0;
    taps = [];
    marks = null;
    result = null;
    newBest = false;
    counting = true;
    phase = "play";
    await tick();
    draw();
    const ctx = gameAudio();
    toPage = audioToPage(ctx);
    t0 = ctx.currentTime + 0.4;
    const total = exercise.bars * BAR_BEATS;
    sounds = [
      bookClicks({ start: t0, beats: COUNT_BEATS, beatSec, beatsPerBar: COUNT_BEATS, sound: "tick" }),
      bookClicks({ start: firstBeat(), beats: total, beatSec, beatsPerBar: BAR_BEATS, sound: "tick", volume: 0.45 }),
    ];
    if (guide) {
      sounds.push(bookHits({ times: onsetsOf(exercise.right).map((o) => firstBeat() + o * beatSec), volume: 0.5, level: "downbeat" }));
      sounds.push(bookHits({ times: onsetsOf(exercise.left).map((o) => firstBeat() + o * beatSec), volume: 0.5, level: "beat" }));
    }
    raf = requestAnimationFrame(frame);
  }

  function frame(t: number = performance.now()) {
    if (phase !== "play") return;
    const startMs = toPage(firstBeat());
    word = countWord(t, toPage(t0), beatSec * 1000);
    counting = t < startMs;
    // The cursor: each hand's latest note to have sounded lights up.
    const beat = (t - startMs) / (beatSec * 1000);
    for (const h of ["right", "left"] as const) {
      const on = onsetsOf(exercise[h]);
      let k = -1;
      while (k + 1 < on.length && on[k + 1]! <= beat) k++;
      if (k !== lit[h]) {
        noteEls[h][lit[h]]?.classList.remove("th-now");
        noteEls[h][k]?.classList.add("th-now");
        lit[h] = k;
      }
    }
    // Graded once the last notes' late taps (and this device's lag) have had their chance.
    const w = Math.max(handWindowMs(onsetsOf(exercise.right), beatSec * 1000), handWindowMs(onsetsOf(exercise.left), beatSec * 1000));
    if (t > toPage(endAt()) + w + Math.max(0, lagMs) + 30) return finish();
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    word = null;
    const beatMs = beatSec * 1000;
    const startMs = toPage(firstBeat());
    // The count-in's taps give this device's lag; they are not part of the exercise.
    const clicks = Array.from({ length: COUNT_BEATS }, (_, k) => toPage(t0 + k * beatSec));
    const counted = taps.filter((x) => x.t < startMs - 0.4 * beatMs).map((x) => x.t);
    lagMs = countInLag(counted, clicks, beatMs).lag ?? $tuner.tapLatencyMs ?? 0;
    const played = taps.filter((x) => x.t >= startMs - 0.4 * beatMs).map((x) => ({ hand: x.hand, at: x.t - lagMs - startMs }));
    result = gradeExercise(exercise, beatMs, { right: played.filter((x) => x.hand === "right").map((x) => x.at), left: played.filter((x) => x.hand === "left").map((x) => x.at) });
    marks = { right: result.right.marks.map((m) => m.tapMs !== null), left: result.left.marks.map((m) => m.tapMs !== null) };
    phase = "done";
    newBest = recordBest("two-hands", result.percent, `${result.percent}% of ${exercise.bars} ${exercise.bars === 1 ? "bar" : "bars"}`);
    best = readBest("two-hands");
  }
  function stop() {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    word = null;
    marks = null;
    phase = "setup";
  }
  onDestroy(stop);

  function tap(hand: "left" | "right") {
    if (phase !== "play") return;
    taps = [...taps, { t: performance.now(), hand }];
    down = { ...down, [hand]: true };
    setTimeout(() => (down = { ...down, [hand]: false }), 90);
  }
  const LEFT_KEYS = new Set(["f", "d", "s", "a"]);
  const RIGHT_KEYS = new Set(["j", "k", "l", ";"]);
  function onKey(e: KeyboardEvent) {
    if (phase !== "play" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") return stop();
    const k = e.key.toLowerCase();
    if (LEFT_KEYS.has(k)) { e.preventDefault(); tap("left"); }
    else if (RIGHT_KEYS.has(k)) { e.preventDefault(); tap("right"); }
  }
  function onVisibility() {
    if (document.hidden && phase === "play") stop();
  }
  const beatsOf = (ex: Exercise, h: "right" | "left") => onsetsOf(ex[h]).map((o) => o.toFixed(3)).join(",");
  const missedText = (r: { hit: number; total: number; extras: number[] }, h: string) => {
    const parts = [];
    if (r.total - r.hit) parts.push(`missed ${r.total - r.hit}`);
    if (r.extras.length) parts.push(`${r.extras.length} extra ${r.extras.length === 1 ? "tap" : "taps"}`);
    return `${h} hand: ${r.hit} of ${r.total}${parts.length ? ` (${parts.join(", ")})` : ""}`;
  };
</script>

<svelte:window on:keydown={onKey} />
<svelte:document on:visibilitychange={onVisibility} />

<div class="two w-full flex flex-col gap-5" data-two-hands data-phase={phase}>
  <section class="sr-panel bg-sr-raise p-4 sm:p-6 flex flex-col gap-4">
    {#if phase === "play"}
      <div class="flex items-center justify-between text-sr-ink">
        <span class="font-bold">{exercise.bars} {exercise.bars === 1 ? "bar" : "bars"} · ♩ = {bpm}</span>
        <button class="sr-btn-quiet flex items-center gap-1.5" on:click={stop}><Square size={14} aria-hidden="true" />Stop</button>
      </div>
      <div data-two-status={counting ? "count" : "play"}>
        <CountIn {word} idle={counting ? "Read the music while it counts in." : "Right hand on top (J), left hand below (F)."} />
      </div>
    {:else if phase === "done" && result}
      <div class="text-center flex flex-col items-center gap-1" data-two-result>
        <p class="sr-label">Exercise played</p>
        <p class="font-display text-5xl font-bold text-sr-ink" data-two-score>{result.percent}%</p>
        <p class="text-sr-ink-2">{result.cleanBars} of {exercise.bars} {exercise.bars === 1 ? "bar" : "bars"} clean. {missedText(result.right, "Right")}. {missedText(result.left, "Left")}.</p>
        <p class="text-sm text-sr-muted">Blue notes were played in time, red ones missed.</p>
        {#if newBest}<p class="font-bold text-sr-mint-ink bg-sr-mint rounded-full px-4 py-1">New best!</p>{/if}
      </div>
    {/if}
    <div class="paper" bind:this={paper} aria-label="Two lines of rhythm: the right hand on top, the left below" data-two-right={beatsOf(exercise, "right")} data-two-left={beatsOf(exercise, "left")}></div>
    {#if phase === "play"}
      <div class="pads">
        <button type="button" class="pad" data-state={down.left ? "down" : "on"} on:pointerdown|preventDefault={() => tap("left")} data-pad="left">
          <b>L</b><span>F key</span>
        </button>
        <button type="button" class="pad" data-state={down.right ? "down" : "on"} on:pointerdown|preventDefault={() => tap("right")} data-pad="right">
          <b>R</b><span>J key</span>
        </button>
      </div>
    {:else}
      <div class="flex flex-wrap gap-2 justify-center items-center">
        <button class="sr-btn game-start flex items-center gap-2" on:click={start} disabled={!!problem} data-two-start>
          {#if phase === "done"}<RotateCcw size={18} aria-hidden="true" />Play it again{:else}<Play size={18} aria-hidden="true" />Start{/if}
        </button>
        <button class="sr-btn-quiet flex items-center gap-2" on:click={another} disabled={!!problem} data-two-new><Shuffle size={16} aria-hidden="true" />New exercise</button>
      </div>
      {#if best}<p class="text-sm text-sr-muted text-center">Your best: {best.label}</p>{/if}
      <p class="text-sr-muted text-sm text-center max-w-xl mx-auto leading-relaxed">
        Two lines of rhythm, one for each hand: the top line with the right hand on J, the bottom line with the left hand on F
        (or the pads). It counts in, 1, 2, Ready, Go, then play it through.
      </p>
      <GameLevels game="two-hands" levels={levelCards} selected={preset} on:select={(e) => pickPreset(e.detail)}>
        <div slot="custom" class="game-opts" style="--game-label-w: 6.5rem">
          {#each HAND_ROWS as h}
            <div class="game-row" role="group" aria-label="{h.label} rhythms">
              <span class="game-row-label">{h.label}</span>
              <div class="game-row-choices">
                {#each CELL_NAMES as c}
                  <button type="button" class="sr-tok cell" class:sr-on={(h.hand === "right" ? right : left).includes(c)} aria-pressed={(h.hand === "right" ? right : left).includes(c)} aria-label={CELL_LABELS[c]} title={CELL_LABELS[c]} on:click={() => toggle(h.hand, c)} data-cell="{h.hand}-{c}">
                    {#if ICONS[c]}<span class="rhythm-icon" aria-hidden="true">{@html ICONS[c]}</span>{:else}<span aria-hidden="true">3 trip.</span>{/if}
                  </button>
                {/each}
              </div>
            </div>
          {/each}
          {#if problem}<p class="text-sm text-sr-danger" role="alert">{problem}</p>{/if}
        </div>
        <div class="game-opts" style="--game-label-w: 6.5rem">
          <div class="game-row" role="group" aria-label="Length">
            <span class="game-row-label">Length</span>
            <div class="game-row-choices">
              {#each BAR_OPTIONS as n}
                <button type="button" class="sr-tok" class:sr-on={bars === n} aria-pressed={bars === n} on:click={() => (bars = n)} data-bars={n}>{n} {n === 1 ? "bar" : "bars"}</button>
              {/each}
            </div>
          </div>
          <div class="game-row" role="group" aria-label="Tempo">
            <span class="game-row-label">Tempo</span>
            <div class="game-row-choices">
              {#each TWO_HANDS_TEMPOS as t}
                <button type="button" class="sr-tok" class:sr-on={bpm === t} aria-pressed={bpm === t} on:click={() => (bpm = t)}>♩ = {t}</button>
              {/each}
            </div>
          </div>
          <div class="game-row">
            <label class="game-check game-row-offset"><input type="checkbox" bind:checked={guide} /> Play the rhythms with me (woodblock)</label>
          </div>
        </div>
      </GameLevels>
    {/if}
  </section>
</div>

<style>
  .paper {
    background: var(--sr-paper);
    border: 1px solid var(--sr-hairline-2);
    border-radius: 20px;
    color: var(--sr-bar);
    padding: 0.35rem 0.75rem;
    width: 100%;
  }
  .paper :global(.th-now path) { fill: var(--sr-action); }
  .paper :global(.th-right path) { fill: var(--sr-action); }
  .paper :global(.th-miss path) { fill: var(--sr-danger); }
  .cell { min-width: 3rem; justify-content: center; }
  .cell :global(svg) { max-height: 1.9rem; width: auto; }
  .pads {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .pad {
    height: 150px;
    border-radius: 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    background: var(--sr-mint);
    color: var(--sr-mint-ink);
    touch-action: manipulation;
    transition: transform 80ms ease;
  }
  .pad b {
    font-family: var(--sr-font-display);
    font-size: 2.5rem;
    line-height: 1;
  }
  .pad span {
    font-size: 0.8rem;
    opacity: 0.8;
  }
  .pad[data-state="down"] {
    background: var(--sr-mint-ink);
    color: var(--sr-mint);
    transform: scale(0.97);
  }
  @media (prefers-reduced-motion: reduce) {
    .pad { transition: none; }
  }
</style>
