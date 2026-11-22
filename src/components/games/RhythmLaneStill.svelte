<script lang="ts">
  /**
   * Tap the rhythm's still lane (Blaine, 19 November 2026: "have the bars
   * always underneath the notes, statically, the distance you would hold that
   * note"; then "need to make it work when there are multiple lines"). A row
   * under each line of music, laid over the drawing: each note's pill starts
   * under its notehead and runs to where the next one is drawn; rests are
   * dashed gaps. Nothing scrolls; a line moves along the row being played
   * and the sounding note's pill glows. A held note that crosses onto the
   * next line goes on in that line's row.
   *
   * Measured from the drawing (`paper`, abcjs with add_classes): each note
   * and rest by its cursor among `.abcjs-note, .abcjs-rest` (as
   * rhythm-marks.ts finds them), its line by its `abcjs-lN` class, a line's
   * end at its last barline, a row's top under the lowest thing drawn on its
   * line (syllables included). RhythmGame leaves room under each line
   * (`%%staffsep` and padding) so a row never covers the next line.
   */
  /** The notes and rests, in beats from the first note of the music. */
  export let notes: { start: number; len: number; cursor: number }[] = [];
  export let rests: { start: number; len: number; cursor: number }[] = [];
  export let totalBeats = 8;
  export let beatsPerBar = 4;
  /** After a round: each note's mark by its cursor (right, close, miss). */
  export let marks: Map<number, "right" | "close" | "miss"> | null = null;
  /** After a round: each tap just where it was graded, and how long it was held (game-score.ts tapMarks). */
  export let taps: TapMark[] | null = null;
  export let paper: HTMLElement | null = null;
  /** Changes each time the music is drawn again, to measure it again. */
  export let drawn = 0;
  /** Each note's length in beats written on its pill (the Beats choice). */
  export let beats = false;
  import { beatLabel } from "../../lib/games/beat-label";
  import { drawnLines, lineOf } from "../../lib/games/rhythm-marks";
  import { onDestroy } from "svelte";
  import type { TapMark } from "../../lib/games/game-score";

  type Row = { from: number; to: number; top: number; left: number; width: number; at: number[]; x: number[]; bars: number[]; barAt: number[] };
  let box: HTMLDivElement;
  let rows: Row[] = [];
  let beatNow = -1;

  /** A beat's x on a row: between the measured points, in proportion (a tap just before the first note, a little before it). */
  function px(r: Row, b: number) {
    const { at, x } = r;
    if (b <= at[0]!) {
      const slope = at.length > 1 ? (x[1]! - x[0]!) / (at[1]! - at[0]!) : 0;
      return x[0]! - Math.min(6, (at[0]! - b) * slope);
    }
    for (let i = 1; i < at.length; i++) {
      if (b <= at[i]!) return x[i - 1]! + ((b - at[i - 1]!) / (at[i]! - at[i - 1]!)) * (x[i]! - x[i - 1]!);
    }
    return x[x.length - 1]!;
  }

  /** The drawing's size against abcjs's own units, so the rows grow with the music (full screen) and shrink on a phone. */
  let k = 1;

  function measure() {
    if (!paper || !box) return;
    const base = box.getBoundingClientRect();
    const els = [...paper.querySelectorAll(".abcjs-note, .abcjs-rest")];
    const svg = paper.querySelector("svg");
    const vb = svg?.viewBox?.baseVal?.width;
    k = svg && vb ? svg.getBoundingClientRect().width / vb : 1;
    const items = [...notes, ...rests].map((n) => ({ at: n.start, el: els[n.cursor] })).filter((p) => p.el).sort((a, b) => a.at - b.at);
    const out: Row[] = [];
    // Lines break at barlines: each starts where the bars before it end.
    for (const { line: l, from, to, bars } of drawnLines(paper, totalBeats, beatsPerBar)) {
      const barXs = bars.map((el) => {
        const r = el.getBoundingClientRect();
        return r.left + r.width / 2 - base.left;
      }).sort((a, b) => a - b);
      // The line's first note or rest is on its first beat, even when it is a
      // tied note held over from the line before (not in the schedule).
      const first = els.find((el) => lineOf(el) === l);
      const mine = items.filter((p) => lineOf(p.el) === l && p.at >= from && p.at < to);
      const points = [...(first && !mine.some((p) => p.el === first) ? [{ at: from, el: first }] : []), ...mine];
      const at = points.map((p) => p.at);
      const x = points.map((p) => p.el!.getBoundingClientRect().left - base.left);
      const end = barXs[barXs.length - 1];
      if (end !== undefined && end > x[x.length - 1]!) {
        at.push(to);
        x.push(end);
      }
      if (x.length) {
        const onLine = [...paper.querySelectorAll(`.abcjs-l${l}`)].map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
        const bottom = Math.max(...onLine.map((r) => r.bottom)) - base.top;
        // Each barline is where its bar ends, so a note that ends on it stops there.
        const barAt = barXs.map((_, j) => from + (j + 1) * beatsPerBar);
        out.push({ from, to, top: bottom + 8 * Math.max(1, k), left: x[0]! - 6, width: x[x.length - 1]! - x[0]! + 12, at, x, bars: barXs, barAt });
      }
    }
    rows = out;
  }
  // The drawing is scaled to its box (abcjs responsive): a new width (full
  // screen, a turned phone) moves every note, so measure again.
  let seen: HTMLElement | null = null;
  let ro: ResizeObserver | null = null;
  $: if (paper !== seen) {
    ro?.disconnect();
    seen = paper;
    if (paper && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => requestAnimationFrame(measure));
      ro.observe(paper);
    }
  }
  onDestroy(() => ro?.disconnect());
  $: notes, rests, totalBeats, beatsPerBar, drawn, paper, requestAnimationFrame(measure);

  /** Where the music is, in beats from its first note; null (or the count-in) shows no line. */
  export function set(beat: number | null) {
    beatNow = beat ?? -1;
  }
  $: playing = rows.findIndex((r) => beatNow >= r.from && beatNow < r.to);

  /**
   * The taps on row i: each at its own x, with the line it was held for (to
   * the row's end when it ran on past it). A tap is on the row its beat is in;
   * one just before the first note, on the first row, and one after the last, on the last.
   */
  function tapsOn(r: Row, i: number, taps: TapMark[] | null, count: number) {
    if (!taps) return [];
    const last = count - 1;
    return taps
      .filter((t) => (t.beat >= r.from || i === 0) && (t.beat < r.to || i === last))
      .map((t) => {
        const x = px(r, t.beat);
        const end = t.up === null ? r.to : Math.min(t.up, r.to);
        const w = px(r, end) - x;
        return { ...t, x, hold: t.up !== null && t.up - t.beat < 0.3 ? 0 : Math.max(0, w) };
      });
  }

  /** The pieces of a note or rest on a row (a held note can run onto the next line). */
  const pieces = (r: Row, start: number, len: number) => {
    const a = Math.max(start, r.from);
    const b = Math.min(start + len, r.to);
    if (b <= a) return [];
    const bar = r.barAt.findIndex((t) => Math.abs(t - b) < 1e-6);
    const end = bar >= 0 ? r.bars[bar]! - 3 : px(r, b);
    return [{ x: px(r, a), w: end - px(r, a), first: a === start }];
  };
</script>

<div class="lanes" bind:this={box} aria-hidden="true" data-rhythm-lane data-still-lane style="--k: {Math.min(1.9, Math.max(0.82, k))}">
  {#each rows as r, i}
    <div class="row" style="top: {r.top}px; left: {r.left}px; width: {r.width}px">
      {#each r.bars as bx}<span class="bar" style="left: {bx - r.left - 1}px"></span>{/each}
      {#each rests as n}
        {#each pieces(r, n.start, n.len) as p}
          <span class="rest" style="left: {p.x - r.left + 3}px; width: {Math.max(8, p.w - 6)}px"></span>
        {/each}
      {/each}
      {#each notes as n (n.cursor)}
        {#each pieces(r, n.start, n.len) as p}
          <span
            class="pill {marks?.get(n.cursor) ?? ''}"
            class:now={!marks && beatNow >= n.start && beatNow < n.start + n.len}
            class:cont={!p.first}
            style="left: {p.x - r.left}px; width: {Math.max(10, p.w - 4)}px"
            data-lane-note={p.first ? n.cursor : undefined}
            data-lane-len={p.first ? n.len : undefined}
          >{#if beats && p.first}<i>{beatLabel(n.len)}</i>{/if}</span>
        {/each}
      {/each}
      {#each tapsOn(r, i, taps, rows.length) as t}
        {#if t.hold}<span class="held {t.kind}" style="left: {t.x - r.left}px; width: {t.hold}px"></span>{/if}
        <span class="tap {t.kind}" style="left: {t.x - r.left}px" data-lane-tap={t.kind} data-tap-beat={t.beat.toFixed(3)}></span>
      {/each}
      {#if playing === i}<span class="head" style="left: {px(r, beatNow) - r.left}px"></span>{/if}
    </div>
  {/each}
</div>

<style>
  .lanes { position: absolute; inset: 0; pointer-events: none; }
  .row { position: absolute; height: calc(34px * var(--k)); border-radius: 12px; background: var(--sr-track); }
  .bar { position: absolute; top: 3px; bottom: 3px; width: 2px; background: var(--sr-ink-2); }
  .pill { position: absolute; top: calc(7px * var(--k)); height: calc(20px * var(--k)); border-radius: 999px; background: var(--sr-action); box-shadow: 0 1px 0 color-mix(in srgb, var(--sr-ink) 25%, transparent); }
  .pill i { display: flex; align-items: center; justify-content: center; height: 100%; overflow: hidden; font-style: normal; font-weight: 800; font-size: calc(13px * var(--k)); line-height: 1; color: #fff; text-shadow: 0 1px 0 color-mix(in srgb, var(--sr-ink) 30%, transparent); }
  .pill.cont { border-top-left-radius: 4px; border-bottom-left-radius: 4px; }
  .pill.now { box-shadow: 0 0 0 3px color-mix(in srgb, var(--sr-action) 35%, transparent); }
  .pill.right { background: #2fb383; }
  .pill.close { background: #e0a100; }
  .pill.miss { background: #e5484d; }
  .rest { position: absolute; top: calc(10px * var(--k)); height: calc(14px * var(--k)); border-radius: 999px; border: 2px dashed var(--sr-hairline-2); }
  /* A tap: a dark line through the row just where it came, its cap coloured by how it was graded. */
  .tap { position: absolute; top: calc(-6px * var(--k)); bottom: calc(-6px * var(--k)); width: 3px; margin-left: -1.5px; border-radius: 2px; background: var(--sr-ink); z-index: 2; }
  .tap::before { content: ""; position: absolute; left: 50%; top: calc(-9px * var(--k)); width: calc(11px * var(--k)); height: calc(11px * var(--k)); transform: translateX(-50%); border-radius: 999px; border: 2px solid var(--sr-paper); background: var(--sr-faint); }
  .tap.right::before { background: #2fb383; }
  .tap.close::before, .tap.short::before { background: #e0a100; }
  .tap.extra { background: var(--sr-danger); }
  .tap.extra::before { background: var(--sr-danger); }
  /* How long it was held: a line along the row's foot. */
  .held { position: absolute; bottom: calc(2px * var(--k)); height: calc(4px * var(--k)); border-radius: 999px; background: color-mix(in srgb, var(--sr-ink) 55%, transparent); z-index: 1; }
  .head { position: absolute; top: 0; bottom: 0; width: calc(3px * var(--k)); margin-left: calc(-1.5px * var(--k)); border-radius: 2px; background: var(--sr-ink); }
</style>
