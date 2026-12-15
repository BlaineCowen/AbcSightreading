<script lang="ts">
  /**
   * Two Hands (two-hands.ts has the rules and the why): a polyrhythm, F for
   * the left hand and J for the right (or the two pads). Right hand alone,
   * left alone, then both; each a run, one miss ends it, the score the beats
   * played clean in a row. A bar of clicks first (tap along with either hand:
   * it measures this device's lag), and the pattern can sound under you as a
   * guide. The best for both hands is kept in this browser (game-best.ts).
   */
  import { onDestroy, onMount, tick } from "svelte";
  import abcjs from "abcjs";
  import { Play, RotateCcw, Square } from "lucide-svelte";
  import { bookClicks, bookHits, gameAudio, loadClicks } from "../../lib/games/game-audio";
  import { HAND_GOAL, RATIOS, TWO_HANDS_TEMPOS, gradeBeat, handOnsets, ratioName, twoHandsAbc, twoHandsWindowMs, type Hands, type Ratio } from "../../lib/games/two-hands";
  import { countInLag } from "../../lib/games/game-lag";
  import { audioToPage } from "../../lib/clap-listener";
  import { readBest, recordBest } from "../../lib/games/game-best";
  import { tuner } from "../../lib/tuner/store";

  const SETUP_KEY = "sr-two-hands";
  let { level, hands, bpm, guide } = (() => {
    const fallback = { level: 1, hands: "right" as Hands, bpm: 50, guide: true };
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      if (!v) return fallback;
      return {
        level: Number.isInteger(v.level) && v.level >= 0 && v.level < RATIOS.length ? (v.level as number) : fallback.level,
        hands: (["right", "left", "both"] as const).includes(v.hands) ? (v.hands as Hands) : fallback.hands,
        bpm: TWO_HANDS_TEMPOS.includes(v.bpm) ? (v.bpm as number) : fallback.bpm,
        guide: v.guide !== false,
      };
    } catch {
      return fallback;
    }
  })();
  $: try { localStorage.setItem(SETUP_KEY, JSON.stringify({ level, hands, bpm, guide })); } catch {}
  $: ratio = RATIOS[level] ?? RATIOS[1]!;
  const HANDS: [Hands, string][] = [["right", "1. Right hand"], ["left", "2. Left hand"], ["both", "3. Both hands"]];

  let phase: "setup" | "play" | "done" = "setup";
  let played: Ratio = ratio;
  let playedHands: Hands = hands;
  let beatSec = 1.2;
  let beatAt: number[] = [];
  let graded = 0;
  let clean = 0;
  let counting = true;
  /** The count-in's beats left, shown big (4, 3, 2, 1), then the hands play. */
  let countLeft = 4;
  let countFrom = 0;
  let raf = 0;
  let sounds: { stop(): void }[] = [];
  let taps: { t: number; hand: "left" | "right" }[] = [];
  let countClicks: number[] = [];
  let countUntil = 0;
  let lagMs = 0;
  let lagSet = false;
  let toPage: (sec: number) => number = (s) => s * 1000;
  let endWhy = "";
  let best = readBest("two-hands");
  let newBest = false;
  let down: { left: boolean; right: boolean } = { left: false, right: false };
  let paper: HTMLDivElement;

  onMount(() => drawPattern());
  $: ratio, paper && drawPattern();
  function drawPattern() {
    if (!paper) return;
    abcjs.renderAbc(paper, twoHandsAbc(ratio).replace("\nL:", "\n%%stretchlast 1\nL:"), { responsive: "resize", staffwidth: 420, paddingtop: 6, paddingbottom: 6 });
  }

  const COUNT_BEATS = 4;
  async function start() {
    played = ratio;
    playedHands = hands;
    beatSec = 60 / bpm;
    graded = 0;
    clean = 0;
    taps = [];
    endWhy = "";
    newBest = false;
    lagSet = false;
    counting = true;
    await loadClicks();
    phase = "play";
    await tick();
    drawPattern();
    const ctx = gameAudio();
    toPage = audioToPage(ctx);
    const t0 = ctx.currentTime + 0.4;
    countFrom = t0;
    countLeft = COUNT_BEATS;
    sounds = [bookClicks({ start: t0, beats: COUNT_BEATS, beatSec, beatsPerBar: COUNT_BEATS, sound: "tick" })];
    countClicks = Array.from({ length: COUNT_BEATS }, (_, k) => toPage(t0 + k * beatSec));
    countUntil = toPage(t0 + COUNT_BEATS * beatSec) - 0.4 * beatSec * 1000;
    beatAt = [t0 + COUNT_BEATS * beatSec];
    bookBeat(beatAt[0]!);
    raf = requestAnimationFrame(frame);
  }

  /** One beat: a click, and the pattern under it when the guide is on (the hands being played only). */
  function bookBeat(at: number) {
    sounds.push(bookClicks({ start: at, beats: 1, beatSec, beatsPerBar: 1, sound: "tick", volume: 0.4 }));
    if (!guide) return;
    if (playedHands !== "left") sounds.push(bookHits({ times: handOnsets(played.right, beatSec).map((s) => at + s), volume: 0.5, level: "downbeat" }));
    if (playedHands !== "right") sounds.push(bookHits({ times: handOnsets(played.left, beatSec).map((s) => at + s), volume: 0.5, level: "beat" }));
  }

  function frame() {
    if (phase !== "play") return;
    const now = gameAudio().currentTime;
    const last = beatAt[beatAt.length - 1]!;
    if (now >= last - 0.15) {
      beatAt = [...beatAt, last + beatSec];
      bookBeat(last + beatSec);
    }
    if (counting) countLeft = Math.max(1, Math.min(COUNT_BEATS, COUNT_BEATS - Math.floor((now - countFrom) / beatSec)));
    if (now >= beatAt[0]!) {
      counting = false;
      if (!lagSet) setLag();
    }
    // A beat is graded once the next one's early taps have had their chance.
    const beatMs = beatSec * 1000;
    const w = Math.max(twoHandsWindowMs(played.right, beatMs), twoHandsWindowMs(played.left, beatMs));
    while (graded < beatAt.length - 1 && toPage(now) > toPage(beatAt[graded + 1]!) + w + 30) {
      if (!gradeOne(graded)) return;
      graded++;
    }
    raf = requestAnimationFrame(frame);
  }

  function setLag() {
    lagSet = true;
    const counted = taps.filter((t) => t.t < countUntil).map((t) => t.t);
    lagMs = countInLag(counted, countClicks, beatSec * 1000).lag ?? $tuner.tapLatencyMs ?? 0;
    taps = taps.filter((t) => t.t >= countUntil);
  }

  function gradeOne(i: number): boolean {
    const beatMs = beatSec * 1000;
    const from = toPage(beatAt[i]!);
    // A tap belongs to the beat it is nearest the notes of: a little before the beat to a little before the next.
    const early = Math.min(twoHandsWindowMs(played.right, beatMs), twoHandsWindowMs(played.left, beatMs));
    const mine = taps.map((t) => ({ ...t, at: t.t - lagMs - from })).filter((t) => t.at >= -early && t.at < beatMs - early);
    const r = gradeBeat(played, playedHands, beatMs, { right: mine.filter((t) => t.hand === "right").map((t) => t.at), left: mine.filter((t) => t.hand === "left").map((t) => t.at) });
    taps = taps.filter((t) => t.t - lagMs - from >= beatMs - early);
    if (r.ok) {
      clean++;
      // One hand learnt: on to the next step.
      if (playedHands !== "both" && clean >= HAND_GOAL) {
        end("");
        return false;
      }
      return true;
    }
    const why = (h: "right" | "left", res: typeof r.right) => {
      if (!res) return "";
      const missed = res.marks.filter((m) => m.tapMs === null).length;
      if (missed) return `The ${h} hand missed ${missed === 1 ? "a note" : `${missed} notes`}.`;
      if (res.extras.length) return `The ${h} hand tapped where there was no note.`;
      return "";
    };
    const stray = playedHands === "right" ? "The left hand tapped: this round is the right hand alone." : playedHands === "left" ? "The right hand tapped: this round is the left hand alone." : "";
    end(why("right", r.right) || why("left", r.left) || stray);
    return false;
  }

  function end(why: string) {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
    endWhy = why;
    phase = "done";
    if (playedHands === "both") {
      newBest = recordBest("two-hands", clean, `${clean} ${clean === 1 ? "beat" : "beats"} of ${ratioName(played)}`);
      best = readBest("two-hands");
    }
  }
  function stop() {
    cancelAnimationFrame(raf);
    for (const s of sounds) s.stop();
    sounds = [];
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
  /** The next step after a clean run of the hand just played. */
  $: nextHands = playedHands === "right" ? "left" : playedHands === "left" ? "both" : null;
  /** A hand just learnt: its next step is the main button. */
  $: showNext = phase === "done" && !!nextHands && endWhy === "";
</script>

<svelte:window on:keydown={onKey} />
<svelte:document on:visibilitychange={onVisibility} />

<div class="two w-full flex flex-col gap-5" data-two-hands data-phase={phase}>
  <section class="sr-panel bg-sr-raise p-4 sm:p-6 flex flex-col gap-4">
    {#if phase === "play"}
      <div class="flex items-center justify-between text-sr-ink">
        <span class="font-display text-2xl font-bold" data-two-clean>{clean} <span class="text-base font-normal text-sr-muted">{clean === 1 ? "beat" : "beats"}</span></span>
        <span class="font-bold">{ratioName(played)} · {playedHands === "both" ? "both hands" : `${playedHands} hand`}</span>
        <button class="sr-btn-quiet flex items-center gap-1.5" on:click={stop}><Square size={14} aria-hidden="true" />Stop</button>
      </div>
      <div class="text-center" aria-live="polite" data-two-status={counting ? "count" : "play"}>
        {#if counting}
          <p class="count font-display font-bold text-sr-action" data-two-count>{countLeft}</p>
          <p class="text-sm text-sr-muted">Tap the clicks with either hand</p>
        {:else}
          <p class="count font-display font-bold text-sr-ink">Play</p>
          <p class="text-sm text-sr-muted">{playedHands === "both" ? "Both hands" : playedHands === "right" ? "Right hand only" : "Left hand only"}</p>
        {/if}
      </div>
    {:else if phase === "done"}
      <div class="text-center flex flex-col items-center gap-1" data-two-result>
        <p class="sr-label">{endWhy ? "Run over" : "Learnt"}</p>
        <p class="font-display text-5xl font-bold text-sr-ink" data-two-score>{clean} {clean === 1 ? "beat" : "beats"}</p>
        <p class="text-sr-ink-2">{endWhy || `${HAND_GOAL} clean beats with the ${playedHands} hand. Now the ${nextHands === "both" ? "two together" : "left hand"}.`}</p>
        {#if newBest}<p class="font-bold text-sr-mint-ink bg-sr-mint rounded-full px-4 py-1">New best!</p>{/if}
      </div>
    {/if}
    <div class="paper" bind:this={paper} aria-label="The pattern: {ratioName(ratio)}, right hand on top"></div>
    {#if phase === "play"}
      <div class="pads">
        <button type="button" class="pad" data-state={down.left ? "down" : playedHands === "right" ? "rest" : "on"} on:pointerdown|preventDefault={() => tap("left")} data-pad="left">
          <b>L</b><span>F key</span>
        </button>
        <button type="button" class="pad" data-state={down.right ? "down" : playedHands === "left" ? "rest" : "on"} on:pointerdown|preventDefault={() => tap("right")} data-pad="right">
          <b>R</b><span>J key</span>
        </button>
      </div>
    {:else}
      <p class="text-sr-muted text-sm text-center max-w-xl mx-auto leading-relaxed">
        Learn each hand ({HAND_GOAL} clean beats), then put them together: the left hand on F, the right on J (or the pads).
        A bar of clicks first: tap along with either hand. One miss ends the run.
      </p>
      <div class="game-opts" style="--game-label-w: 5.75rem">
        <div class="game-row" role="group" aria-label="Pattern">
          <span class="game-row-label">Pattern</span>
          <div class="game-row-choices">
            {#each RATIOS as r, i}
              <button type="button" class="sr-tok" class:sr-on={level === i} aria-pressed={level === i} on:click={() => (level = i)} data-ratio={i}>{ratioName(r)}</button>
            {/each}
          </div>
        </div>
        <div class="game-row" role="group" aria-label="Hands">
          <span class="game-row-label">Hands</span>
          <div class="game-row-choices">
            {#each HANDS as [h, label]}
              <button type="button" class="sr-tok" class:sr-on={hands === h} aria-pressed={hands === h} on:click={() => (hands = h)} data-hands={h}>{label}</button>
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
          <label class="game-check game-row-offset"><input type="checkbox" bind:checked={guide} /> Play the pattern under me</label>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 justify-center items-center pt-1">
        {#if showNext}
          <button class="sr-btn game-start" on:click={() => { hands = nextHands ?? hands; start(); }}><Play size={18} aria-hidden="true" />Next: {nextHands === "both" ? "both hands" : "left hand"}</button>
        {/if}
        <button class="flex items-center gap-2" class:sr-btn={!showNext} class:game-start={!showNext} class:sr-btn-quiet={showNext} on:click={start} data-two-start>
          {#if phase === "done"}<RotateCcw size={18} aria-hidden="true" />Play again{:else}<Play size={18} aria-hidden="true" />Start{/if}
        </button>
      </div>
      {#if best}<p class="text-sm text-sr-muted text-center">Your best with both hands: {best.label}</p>{/if}
    {/if}
  </section>
</div>

<style>
  .count { font-size: 3rem; line-height: 1; }
  .paper {
    background: var(--sr-paper);
    border: 1px solid var(--sr-hairline-2);
    border-radius: 20px;
    color: var(--sr-bar);
    padding: 0.35rem 0.75rem;
    width: 100%;
    max-width: 30rem;
    margin: 0 auto;
  }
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
  .pad[data-state="rest"] {
    background: var(--sr-track);
    color: var(--sr-muted);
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
