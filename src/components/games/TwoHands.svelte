<script lang="ts">
  /**
   * Two Hands (two-hands.ts has the rules and the why): two separate rhythm
   * lines, the right hand's on top (J, or the right pad), the left hand's
   * below (F, or the left pad). Each turn is a bar of count-in, "1, 2, Ready,
   * Go" (count-in.ts), with the new lines already up to read, then the bar to
   * play. Both hands clean scores the bar; one miss ends the run, and the
   * last bar stays up with each note marked. Taps during the first count-in
   * measure this device's lag. The best is kept in this browser.
   */
  import { onDestroy, onMount, tick } from "svelte";
  import abcjs from "abcjs";
  import { Play, RotateCcw, Square } from "lucide-svelte";
  import CountIn from "./CountIn.svelte";
  import { bookClicks, bookHits, gameAudio, loadClicks } from "../../lib/games/game-audio";
  import { BAR_BEATS, TWO_HANDS_TEMPOS, TWO_LEVELS, gradeBar, handWindowMs, makePair, pairAbc, type Pair } from "../../lib/games/two-hands";
  import { COUNT_BEATS, countWord } from "../../lib/games/count-in";
  import { countInLag } from "../../lib/games/game-lag";
  import { audioToPage } from "../../lib/clap-listener";
  import { readBest, recordBest } from "../../lib/games/game-best";
  import { tuner } from "../../lib/tuner/store";

  const SETUP_KEY = "sr-two-hands";
  let { level, bpm, guide } = (() => {
    const fallback = { level: 0, bpm: 60, guide: false };
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      if (!v) return fallback;
      return {
        level: Number.isInteger(v.level) && v.level >= 0 && v.level < TWO_LEVELS.length ? (v.level as number) : fallback.level,
        bpm: TWO_HANDS_TEMPOS.includes(v.bpm) ? (v.bpm as number) : fallback.bpm,
        guide: v.guide === true,
      };
    } catch {
      return fallback;
    }
  })();
  $: try { localStorage.setItem(SETUP_KEY, JSON.stringify({ level, bpm, guide })); } catch {}

  let phase: "setup" | "play" | "done" = "setup";
  let played = 0;
  let beatSec = 1;
  let t0 = 0;
  /** The turn being counted in or played, its lines, and the next turn's (made when its clicks are booked). */
  let turn = 0;
  let pairs: Pair[] = [];
  let bars = 0;
  let counting = true;
  let word: string | null = null;
  let raf = 0;
  let sounds: { stop(): void }[] = [];
  let taps: { t: number; hand: "left" | "right" }[] = [];
  let lagMs = 0;
  let lagSet = false;
  let toPage: (sec: number) => number = (s) => s * 1000;
  let endWhy = "";
  let best = readBest("two-hands");
  let newBest = false;
  let down: { left: boolean; right: boolean } = { left: false, right: false };
  let paper: HTMLDivElement;
  let marks: { right: (boolean | null)[]; left: (boolean | null)[] } | null = null;

  const TURN_BEATS = COUNT_BEATS + BAR_BEATS;
  const countAt = (k: number) => t0 + k * TURN_BEATS * beatSec;
  const barAt = (k: number) => countAt(k) + COUNT_BEATS * beatSec;

  /** A sample pair for the setup screen, redrawn when the level changes. */
  let sample: Pair = makePair(level);
  $: sample = makePair(level);
  /** The turn on the staff: the next one's lines go up as its count-in starts (time to read them), before the last bar is graded. */
  let showTurn = 0;
  $: shown = phase === "setup" ? sample : pairs[showTurn] ?? sample;
  onMount(() => draw(shown));
  $: if (paper) draw(shown, marks);

  function draw(p: Pair, m: typeof marks = null) {
    if (!paper) return;
    abcjs.renderAbc(paper, pairAbc(p), { responsive: "resize", staffwidth: Math.max(300, Math.min(520, paper.clientWidth / 1.05)), add_classes: true, paddingtop: 6, paddingbottom: 0 });
    if (!m) return;
    for (const [v, list] of [["0", m.right], ["1", m.left]] as const) {
      paper.querySelectorAll(`.abcjs-note.abcjs-v${v}`).forEach((n, k) => {
        const ok = list[k];
        if (ok !== null && ok !== undefined) n.classList.add(ok ? "th-right" : "th-miss");
      });
    }
  }

  let starting = false;
  async function start() {
    if (starting) return;
    starting = true;
    played = level;
    beatSec = 60 / bpm;
    turn = 0;
    showTurn = 0;
    bars = 0;
    taps = [];
    endWhy = "";
    marks = null;
    newBest = false;
    lagSet = false;
    counting = true;
    pairs = [makePair(played)];
    try {
      await loadClicks();
    } finally {
      starting = false;
    }
    phase = "play";
    await tick();
    const ctx = gameAudio();
    toPage = audioToPage(ctx);
    t0 = ctx.currentTime + 0.4;
    sounds = [];
    bookTurn(0);
    raf = requestAnimationFrame(frame);
  }

  /** A turn's clicks (the count-in's, then the bar's) and, with the guide on, its two lines on the woodblock. */
  function bookTurn(k: number) {
    sounds.push(bookClicks({ start: countAt(k), beats: COUNT_BEATS, beatSec, beatsPerBar: COUNT_BEATS, sound: "tick" }));
    sounds.push(bookClicks({ start: barAt(k), beats: BAR_BEATS, beatSec, beatsPerBar: BAR_BEATS, sound: "tick", volume: 0.45 }));
    const p = pairs[k];
    if (!guide || !p) return;
    sounds.push(bookHits({ times: p.right.onsets.map((o) => barAt(k) + o * beatSec), volume: 0.5, level: "downbeat" }));
    sounds.push(bookHits({ times: p.left.onsets.map((o) => barAt(k) + o * beatSec), volume: 0.5, level: "beat" }));
  }

  function frame() {
    if (phase !== "play") return;
    const now = gameAudio().currentTime;
    // The next turn: its lines made and its clicks booked a little ahead.
    if (pairs.length === turn + 1 && now >= countAt(turn + 1) - 0.3) {
      pairs = [...pairs, makePair(played)];
      bookTurn(turn + 1);
    }
    const k = Math.max(0, Math.floor((now - t0) / (TURN_BEATS * beatSec)));
    if (k !== showTurn && pairs[k]) showTurn = k;
    word = countWord(now, countAt(k), beatSec);
    counting = now < barAt(k);
    if (!counting && !lagSet) setLag();
    // The bar is graded once its last notes' late taps have had their chance.
    const p = pairs[turn]!;
    const beatMs = beatSec * 1000;
    const w = Math.max(handWindowMs(p.right.onsets, beatMs), handWindowMs(p.left.onsets, beatMs));
    // Taps are judged with this device's lag taken off, so the last of them may come that much later.
    if (performance.now() > toPage(countAt(turn + 1)) + w + Math.max(0, lagMs) + 30) {
      if (!gradeTurn()) return;
      turn++;
    }
    raf = requestAnimationFrame(frame);
  }

  function setLag() {
    lagSet = true;
    const clicks = Array.from({ length: COUNT_BEATS }, (_, k) => toPage(t0 + k * beatSec));
    const counted = taps.filter((t) => t.t < toPage(barAt(0)) - 0.4 * beatSec * 1000).map((t) => t.t);
    lagMs = countInLag(counted, clicks, beatSec * 1000).lag ?? $tuner.tapLatencyMs ?? 0;
  }

  function gradeTurn(): boolean {
    const p = pairs[turn]!;
    const beatMs = beatSec * 1000;
    const from = toPage(barAt(turn));
    const barMs = BAR_BEATS * beatMs;
    const take = (hand: "right" | "left") => {
      const w = handWindowMs(p[hand].onsets, beatMs);
      return taps.filter((t) => t.hand === hand).map((t) => t.t - lagMs - from).filter((at) => at >= -w && at < barMs - w);
    };
    const r = gradeBar(p, beatMs, { right: take("right"), left: take("left") });
    // Taps up to here are spent; the next bar's early ones stay.
    taps = taps.filter((t) => t.t - lagMs - from >= barMs - Math.max(handWindowMs(p.right.onsets, beatMs), handWindowMs(p.left.onsets, beatMs)));
    if (r.ok) {
      bars++;
      return true;
    }
    const why = (h: "right" | "left") => {
      const res = r[h];
      const missed = res.marks.filter((m) => m.tapMs === null).length;
      if (missed) return `The ${h} hand missed ${missed === 1 ? "a note" : `${missed} notes`}.`;
      if (res.extras.length) return `The ${h} hand tapped where there was no note.`;
      return "";
    };
    showTurn = turn;
    marks = { right: r.right.marks.map((m) => m.tapMs !== null), left: r.left.marks.map((m) => m.tapMs !== null) };
    end(why("right") || why("left"));
    return false;
  }

  function end(why: string) {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    word = null;
    endWhy = why;
    phase = "done";
    newBest = recordBest("two-hands", bars, `${bars} ${bars === 1 ? "bar" : "bars"}, ${TWO_LEVELS[played]!.name.toLowerCase()}`);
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
  const beatsOf = (p: Pair | undefined, h: "right" | "left") => (p ? p[h].onsets.map((o) => o.toFixed(3)).join(",") : "");
</script>

<svelte:window on:keydown={onKey} />
<svelte:document on:visibilitychange={onVisibility} />

<div class="two w-full flex flex-col gap-5" data-two-hands data-phase={phase}>
  <section class="sr-panel bg-sr-raise p-4 sm:p-6 flex flex-col gap-4">
    {#if phase === "play"}
      <div class="flex items-center justify-between text-sr-ink">
        <span class="font-display text-2xl font-bold" data-two-clean>{bars} <span class="text-base font-normal text-sr-muted">{bars === 1 ? "bar" : "bars"}</span></span>
        <span class="font-bold">{TWO_LEVELS[played]?.name}</span>
        <button class="sr-btn-quiet flex items-center gap-1.5" on:click={stop}><Square size={14} aria-hidden="true" />Stop</button>
      </div>
      <div data-two-status={counting ? "count" : "play"}>
        <CountIn {word} idle={counting ? "Read the two lines while it counts in." : "Play: right hand on top, left hand below."} />
      </div>
    {:else if phase === "done"}
      <div class="text-center flex flex-col items-center gap-1" data-two-result>
        <p class="sr-label">Run over</p>
        <p class="font-display text-5xl font-bold text-sr-ink" data-two-score>{bars} {bars === 1 ? "bar" : "bars"}</p>
        <p class="text-sr-ink-2">{endWhy}{marks ? " The last bar is below: blue notes were played, red ones missed." : ""}</p>
        {#if newBest}<p class="font-bold text-sr-mint-ink bg-sr-mint rounded-full px-4 py-1">New best!</p>{/if}
      </div>
    {/if}
    <div class="paper-wrap">
      <div class="paper" bind:this={paper} aria-label="Two lines of rhythm: the right hand on top, the left below" data-two-right={beatsOf(shown, "right")} data-two-left={beatsOf(shown, "left")}></div>
    </div>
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
      <p class="text-sr-muted text-sm text-center max-w-xl mx-auto leading-relaxed">
        Two lines of rhythm, one for each hand: the top line with the right hand on J, the bottom line with the left hand
        on F (or the pads). Each bar is counted in, 1, 2, Ready, Go, with the next lines already up. One miss ends the run.
      </p>
      <div class="game-opts" style="--game-label-w: 5.75rem">
        <div class="game-row" role="group" aria-label="Level">
          <span class="game-row-label">Level</span>
          <div class="game-row-choices">
            {#each TWO_LEVELS as l, i}
              <button type="button" class="sr-tok" class:sr-on={level === i} aria-pressed={level === i} on:click={() => (level = i)} data-level={i}>{i + 1}. {l.name}</button>
            {/each}
          </div>
          <p class="game-row-help">{TWO_LEVELS[level]?.detail}</p>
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
      <div class="flex flex-wrap gap-2 justify-center items-center pt-1">
        <button class="sr-btn game-start flex items-center gap-2" on:click={start} data-two-start>
          {#if phase === "done"}<RotateCcw size={18} aria-hidden="true" />Play again{:else}<Play size={18} aria-hidden="true" />Start{/if}
        </button>
      </div>
      {#if best}<p class="text-sm text-sr-muted text-center">Your best: {best.label}</p>{/if}
    {/if}
  </section>
</div>

<style>
  .paper-wrap {
    position: relative;
    width: 100%;
    max-width: 36rem;
    margin: 0 auto;
  }
  .paper {
    background: var(--sr-paper);
    border: 1px solid var(--sr-hairline-2);
    border-radius: 20px;
    color: var(--sr-bar);
    padding: 0.35rem 0.75rem;
  }
  .paper :global(.th-right path) { fill: var(--sr-action); }
  .paper :global(.th-miss path) { fill: var(--sr-danger); }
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
