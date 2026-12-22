<script lang="ts">
  /**
   * Rhythm Echo (echo.ts has the rules and the why): a bar on the woodblock,
   * then the player taps it back in the next bar while the click goes on.
   * The music of each bar shows only once it is echoed. One miss ends the
   * run; the score is the bars echoed in a row. Played on this device; the
   * best is kept in this browser (game-best.ts).
   */
  import { onDestroy, tick } from "svelte";
  import abcjs from "abcjs";
  import { Play, Square, RotateCcw, Hand } from "lucide-svelte";
  import GameLevels from "./GameLevels.svelte";
  import RhythmSetup from "./RhythmSetup.svelte";
  import { bookClicks, bookHits, gameAudio, loadClicks } from "../../lib/games/game-audio";
  import { RHYTHM_LEVELS, customLevel, levelNews, rhythmLevel, roundParams } from "../../lib/games/rhythm-levels";
  import { ECHO_BATCH_BARS, ECHO_TEMPOS, barAbc, echoBpm, echoWindowMs, gradeEcho, splitBars, type EchoBar, type EchoResult } from "../../lib/games/echo";
  import { countInLag } from "../../lib/games/game-lag";
  import { countWord } from "../../lib/games/count-in";
  import { readBest, recordBest } from "../../lib/games/game-best";
  import { audioToPage } from "../../lib/clap-listener";
  import { beatUnitOf } from "../../lib/meter";
  import { tuner } from "../../lib/tuner/store";

  // ── Setup (remembered in this browser) ──────────────────────────────────
  const SETUP_KEY = "sr-echo-game";
  type Own = { meters: string[]; rhythms: string[] };
  let { levelId, own, startBpm } = (() => {
    const fallback = { levelId: RHYTHM_LEVELS[0]!.id, own: { meters: ["4/4"], rhythms: [...RHYTHM_LEVELS[Math.min(2, RHYTHM_LEVELS.length - 1)]!.rhythms] } as Own, startBpm: 72 };
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      if (!v) return fallback;
      return {
        levelId: v.levelId === "custom" || RHYTHM_LEVELS.some((l) => l.id === v.levelId) ? v.levelId : fallback.levelId,
        own: Array.isArray(v.own?.meters) && Array.isArray(v.own?.rhythms) ? { meters: v.own.meters, rhythms: v.own.rhythms } : fallback.own,
        startBpm: ECHO_TEMPOS.includes(v.startBpm) ? v.startBpm : fallback.startBpm,
      };
    } catch {
      return fallback;
    }
  })();
  $: try { localStorage.setItem(SETUP_KEY, JSON.stringify({ levelId, own, startBpm })); } catch {}
  $: level = levelId === "custom" ? customLevel(own.meters, own.rhythms) : rhythmLevel(levelId);
  function pickLevel(i: number) {
    levelId = i < 0 ? "custom" : RHYTHM_LEVELS[i]?.id ?? levelId;
  }
  $: levelIndex = levelId === "custom" ? -1 : RHYTHM_LEVELS.findIndex((l) => l.id === levelId);

  const figureSvgs = import.meta.glob("../../assets/svgs/*.svg", { as: "raw", eager: true }) as Record<string, string>;
  const svgOf = (name: string) => figureSvgs[`../../assets/svgs/${name}.svg`] ?? "";
  const levelCards = levelNews().map((n, i) => ({
    name: RHYTHM_LEVELS[i]!.name,
    icons: n.figures.map(svgOf).filter(Boolean),
    meters: n.all ? RHYTHM_LEVELS[i]!.meters : n.meters,
    detail: n.all ? "Everything, in every meter" : undefined,
  }));

  // ── The run ─────────────────────────────────────────────────────────────
  type Phase = "setup" | "play" | "done";
  type Turn = { bar: EchoBar; listenAt: number; echoAt: number; endAt: number; beatSec: number; bpm: number; sounds: { stop(): void }[] };
  type Shown = { id: number; abc: string; result: EchoResult | null; failed: boolean };
  let phase: Phase = "setup";
  let problem = "";
  let loading = false;
  let header: string[] = [];
  let queue: EchoBar[] = [];
  let beatsPerBar = 4;
  let beatUnits = 8;
  let meter = "4/4";
  let turns: Turn[] = [];
  let echoed = 0;
  let bpmNow = 72;
  let status: "count" | "listen" | "echo" = "count";
  /** The count-in's word (1, 2, Ready, Go), shown as the status while it counts. */
  let word: string | null = null;
  let beatInBar = 0;
  let shown: Shown[] = [];
  let shownId = 0;
  let taps: number[] = [];
  let countClicks: number[] = [];
  let countUntil = 0;
  let lagMs = 0;
  let raf = 0;
  let toPage: (sec: number) => number = (s) => s * 1000;
  let countSound: { stop(): void } | null = null;
  let fetching: Promise<void> | null = null;
  let endWhy = "";
  let best = readBest("echo");
  let newBest = false;
  let padDown = false;

  async function fetchBars() {
    const r = roundParams(level, { bars: ECHO_BATCH_BARS, bpm: startBpm, meter: queue.length || turns.length ? meter : undefined });
    const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r.params) });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error ?? "Could not write a rhythm.");
    const split = splitBars(data.data[0] as string);
    if (!turns.length && !queue.length) {
      meter = r.meter;
      beatsPerBar = r.beatsPerBar;
      beatUnits = beatUnitOf(r.meter);
      header = split.header;
    }
    // A bar that is not a whole bar (a pickup, a cut-off last bar) is never echoed.
    queue = [...queue, ...split.bars.filter((b) => b.units === beatsPerBar * beatUnits)];
  }
  function topUp() {
    if (queue.length >= 3 || fetching) return;
    fetching = fetchBars().catch(() => {}).finally(() => (fetching = null));
  }

  async function start() {
    if (!level.rhythms.length) {
      problem = "Choose at least one rhythm.";
      return;
    }
    stopSounds();
    problem = "";
    loading = true;
    queue = [];
    turns = [];
    shown = [];
    echoed = 0;
    taps = [];
    endWhy = "";
    newBest = false;
    try {
      await Promise.all([fetchBars(), loadClicks()]);
    } catch (e) {
      problem = e instanceof Error ? e.message : "Could not write a rhythm.";
      loading = false;
      return;
    }
    loading = false;
    if (!queue.length) {
      problem = "Could not write a rhythm.";
      return;
    }
    phase = "play";
    await tick();
    const ctx = gameAudio();
    toPage = audioToPage(ctx);
    bpmNow = startBpm;
    const beatSec = 60 / startBpm;
    const t0 = ctx.currentTime + 0.4;
    // A bar of count-in: tapping along measures this device's lag.
    countSound = bookClicks({ start: t0, beats: beatsPerBar, beatSec, beatsPerBar, sound: "tick" });
    countClicks = Array.from({ length: beatsPerBar }, (_, k) => toPage(t0 + k * beatSec));
    countUntil = toPage(t0 + beatsPerBar * beatSec);
    status = "count";
    book(t0 + beatsPerBar * beatSec, startBpm);
    raf = requestAnimationFrame(frame);
  }

  /** Books the next turn: a bar heard, then the same bar's length to echo it. */
  function book(at: number, bpm: number) {
    const bar = queue.shift();
    topUp();
    if (!bar) return void end("The rhythms ran out. Well done!");
    const beatSec = 60 / bpm;
    const barSec = beatsPerBar * beatSec;
    const sounds = [
      bookClicks({ start: at, beats: beatsPerBar * 2, beatSec, beatsPerBar, sound: "tick", volume: 0.45 }),
      bookHits({ times: bar.onsets.map((u) => at + (u / beatUnits) * beatSec) }),
    ];
    turns = [...turns, { bar, listenAt: at, echoAt: at + barSec, endAt: at + 2 * barSec, beatSec, bpm, sounds }];
  }

  function frame() {
    if (phase !== "play") return;
    const ctx = gameAudio();
    const now = ctx.currentTime;
    const turn = turns.find((t) => now < t.endAt) ?? null;
    if (turn) {
      const inBar = (sec: number) => Math.floor((now - sec) / turn.beatSec);
      if (now < turn.listenAt) {
        status = "count";
        word = countWord(now, turn.listenAt - beatsPerBar * turn.beatSec, turn.beatSec, beatsPerBar);
        beatInBar = Math.max(0, beatsPerBar - Math.ceil((turn.listenAt - now) / turn.beatSec));
      } else if (now < turn.echoAt) {
        status = "listen";
        beatInBar = inBar(turn.listenAt);
      } else {
        status = "echo";
        beatInBar = Math.min(beatsPerBar - 1, inBar(turn.echoAt));
        // The next turn is booked as this echo begins, so the click never stops.
        if (turns[turns.length - 1] === turn) {
          if (!lagSet) setLag();
          book(turn.endAt, echoBpm(startBpm, echoed + 1));
        }
      }
    }
    // Each echo graded once its last note's window has passed (a moment into the next bar).
    for (const t of turns) {
      if (phase !== "play") break;
      if (!graded.has(t) && now > t.endAt + echoWindowMs(t.beatSec * 1000) / 1000 + 0.03) grade(t);
    }
    if (phase !== "play") return;
    raf = requestAnimationFrame(frame);
  }

  let lagSet = false;
  function setLag() {
    lagSet = true;
    const counted = taps.filter((t) => t < countUntil);
    const fromCount = countInLag(counted, countClicks, (60 / startBpm) * 1000).lag;
    lagMs = fromCount ?? $tuner.tapLatencyMs ?? 0;
    taps = taps.filter((t) => t >= countUntil);
  }

  const graded = new Set<Turn>();
  function grade(turn: Turn) {
    graded.add(turn);
    const beatMs = turn.beatSec * 1000;
    const win = echoWindowMs(beatMs);
    const from = toPage(turn.echoAt);
    const to = toPage(turn.endAt);
    const mine = taps.map((t) => t - lagMs - from).filter((t) => t >= -win && t <= to - from + win);
    const onsets = turn.bar.onsets.map((u) => (u / beatUnits) * beatMs);
    const r = gradeEcho(onsets, mine, win);
    // A tap past the bar's end that matched nothing belongs to the next bar's listening: not an extra.
    const extras = r.extras.filter((t) => t < to - from);
    const result: EchoResult = { ...r, extras, ok: r.marks.every((m) => m.tapMs !== null) && extras.length === 0 };
    taps = taps.filter((t) => t - lagMs > to + win);
    reveal(turn.bar, result, !result.ok);
    if (result.ok) {
      echoed++;
      bpmNow = echoBpm(startBpm, echoed);
    } else {
      const missed = result.marks.filter((m) => m.tapMs === null).length;
      end(missed ? `${missed === 1 ? "A note" : `${missed} notes`} missed or too far off the beat.` : `${extras.length === 1 ? "A tap" : `${extras.length} taps`} where there was no note.`);
    }
  }

  function reveal(bar: EchoBar, result: EchoResult | null, failed: boolean) {
    shown = [...shown, { id: ++shownId, abc: barAbc(header, bar), result, failed }].slice(-4);
  }

  function end(why: string) {
    stopSounds();
    cancelAnimationFrame(raf);
    endWhy = why;
    phase = "done";
    const label = `${echoed} ${echoed === 1 ? "bar" : "bars"}`;
    newBest = recordBest("echo", echoed, label);
    best = readBest("echo");
  }
  function stop() {
    stopSounds();
    cancelAnimationFrame(raf);
    phase = "setup";
  }
  function stopSounds() {
    countSound?.stop();
    countSound = null;
    for (const t of turns) for (const s of t.sounds) s.stop();
    lagSet = false;
    graded.clear();
  }
  onDestroy(() => {
    stopSounds();
    cancelAnimationFrame(raf);
  });

  // ── Taps ────────────────────────────────────────────────────────────────
  function tap() {
    if (phase !== "play") return;
    taps = [...taps, performance.now()];
    padDown = true;
    setTimeout(() => (padDown = false), 90);
  }
  function onKey(e: KeyboardEvent) {
    if (phase !== "play" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") return stop();
    if (e.key === "Tab") return;
    e.preventDefault();
    tap();
  }
  function onVisibility() {
    if (document.hidden && phase === "play") stop();
  }

  // ── A bar drawn once echoed ─────────────────────────────────────────────
  const RIGHT = "#2f6fe0";
  const WRONG = "#d13f2f";
  function drawBar(node: HTMLElement, s: Shown) {
    abcjs.renderAbc(node, s.abc, { staffwidth: 200, scale: 1.4, paddingtop: 0, paddingbottom: 0, paddingleft: 0, paddingright: 4, add_classes: true });
    const notes = [...node.querySelectorAll(".abcjs-note")];
    s.result?.marks.forEach((m, i) => {
      const el = notes[i];
      if (el) el.querySelectorAll("path").forEach((p) => p.setAttribute("fill", m.tapMs === null ? WRONG : RIGHT));
    });
  }
</script>

<svelte:window on:keydown={onKey} />
<svelte:document on:visibilitychange={onVisibility} />

<div class="echo w-full flex flex-col gap-5" data-echo-game data-phase={phase}>
  {#if phase === "setup" || phase === "done"}
    {#if phase === "done"}
      <section class="sr-panel bg-sr-raise p-6 text-center flex flex-col items-center gap-2" data-echo-result>
        <p class="sr-label">Run over</p>
        <p class="font-display text-5xl font-bold text-sr-ink" data-echo-score>{echoed} {echoed === 1 ? "bar" : "bars"}</p>
        <p class="text-sr-ink-2">{endWhy}</p>
        {#if newBest}<p class="font-bold text-sr-mint-ink bg-sr-mint rounded-full px-4 py-1">New best!</p>
        {:else if best}<p class="text-sm text-sr-muted">Your best: {best.label}</p>{/if}
        {#if shown.length}
          <div class="bars mt-2" aria-label="The last bars, as written">
            {#each shown as s (s.id)}<div class="bar" class:failed={s.failed} use:drawBar={s}></div>{/each}
          </div>
          <p class="text-xs text-sr-muted">Blue notes you echoed, red the ones that were missed.</p>
        {/if}
        <button class="sr-btn mt-3 flex items-center gap-1.5" on:click={start} disabled={loading}><RotateCcw size={16} aria-hidden="true" />Play again</button>
      </section>
    {/if}

    <section class="flex flex-col gap-4">
      <p class="text-sr-muted text-sm text-center max-w-xl mx-auto leading-relaxed">
        Listen to a bar on the woodblock, then tap it back in the next bar while the click keeps going. Space, any key, or
        the pad. One miss ends the run, and every four bars it gets a little faster.
      </p>
      <GameLevels levels={levelCards} selected={levelIndex} game="echo" on:select={(e) => pickLevel(e.detail)}>
        <div slot="custom"><RhythmSetup bind:meters={own.meters} bind:rhythms={own.rhythms} /></div>
        <div class="game-opts" style="--game-label-w: 8rem">
          <div class="game-row" role="group" aria-label="Starting tempo">
            <span class="game-row-label">Starting tempo</span>
            <div class="game-row-choices">
              {#each ECHO_TEMPOS as t}
                <button type="button" class="sr-tok" class:sr-on={startBpm === t} aria-pressed={startBpm === t} on:click={() => (startBpm = t)}>{t}</button>
              {/each}
            </div>
          </div>
        </div>
      </GameLevels>
      {#if problem}<p class="text-center text-sr-danger" role="status">{problem}</p>{/if}
      {#if phase === "setup"}
        <button class="sr-btn game-start" on:click={start} disabled={loading} data-echo-start>
          <Play size={18} aria-hidden="true" />{loading ? "Writing rhythms…" : "Start"}
        </button>
        {#if best}<p class="text-sm text-sr-muted text-center">Your best: {best.label}</p>{/if}
      {/if}
    </section>
  {:else}
    <section class="play sr-panel bg-sr-raise p-5 sm:p-8 flex flex-col items-center gap-5">
      <div class="hud w-full flex items-center justify-between text-sr-ink">
        <span class="font-display text-2xl font-bold" data-echo-count>{echoed} <span class="text-base font-normal text-sr-muted">{echoed === 1 ? "bar" : "bars"}</span></span>
        <span class="tabular-nums text-sr-muted">♩ = {bpmNow}</span>
        <button class="sr-btn-quiet flex items-center gap-1.5" on:click={stop}><Square size={14} aria-hidden="true" />Stop</button>
      </div>
      <p class="status font-display font-bold" data-status={status} data-echo-status={status} aria-live="polite">
        {status === "count" ? word ?? "Get ready" : status === "listen" ? "Listen" : "Your turn"}
      </p>
      <div class="beats" aria-hidden="true">
        {#each Array(beatsPerBar) as _, i}<span class="beat" data-state={i === beatInBar ? "on" : i < beatInBar ? "past" : "off"}></span>{/each}
      </div>
      <button type="button" class="pad" data-state={padDown ? "down" : status} on:pointerdown|preventDefault={tap} aria-label="Tap">
        <Hand size={40} aria-hidden="true" />
      </button>
      <div class="bars" aria-label="The bars you have echoed, as written">
        {#each shown as s (s.id)}<div class="bar" use:drawBar={s}></div>{/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .status {
    font-size: clamp(2rem, 7vw, 3.5rem);
    line-height: 1;
    color: var(--sr-ink);
  }
  .status[data-status="listen"] { color: var(--sr-sky-ink); }
  .status[data-status="echo"] { color: var(--sr-mint-ink); }
  .beats {
    display: flex;
    gap: 12px;
  }
  .beat {
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: var(--sr-track);
  }
  .beat[data-state="past"] { background: var(--sr-hairline); }
  .beat[data-state="on"] { background: var(--sr-action); }
  .pad {
    width: min(70vw, 260px);
    height: 140px;
    border-radius: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--sr-track);
    color: var(--sr-muted);
    touch-action: manipulation;
    transition: transform 80ms ease, background 120ms ease;
  }
  .pad[data-state="echo"] { background: var(--sr-mint); color: var(--sr-mint-ink); }
  .pad[data-state="listen"] { background: var(--sr-sky); color: var(--sr-sky-ink); }
  .pad[data-state="down"] { background: var(--sr-mint-ink); color: var(--sr-mint); transform: scale(0.97); }
  @media (prefers-reduced-motion: reduce) {
    .pad { transition: none; }
  }
  .bars {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    min-height: 96px;
  }
  .bar {
    background: var(--sr-paper);
    border-radius: 16px;
    padding: 8px 6px 0;
    width: 300px;
    max-width: 100%;
  }
  .bar.failed { outline: 3px solid var(--sr-danger); }
</style>
