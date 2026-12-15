/**
 * Two Hands: two separate rhythm lines, one for each hand (Blaine, 15
 * December 2026: "two completely separate rhythm lines that you would have
 * to play one on one hand, one on the other hand ... instead of just
 * selected 2 versus 3"; it began on 12 December as polyrhythms only, which
 * are now its last level). The right hand reads the top line on J, the left
 * the bottom line on F. Each turn is a bar of count-in (1, 2, Ready, Go) and
 * a bar to play; a bar played clean by both hands scores, one miss ends the
 * run.
 *
 * Pure: the beat cells each level draws from, a pair of lines, the pair as
 * ABC, and the grading of a bar.
 */
import { echoWindowMs, gradeEcho, type EchoResult } from "./echo";

/** A beat (or two) of rhythm: ABC at L:1/16 (a quarter is 4), and its notes in beats from its start. */
export type Cell = { abc: string; beats: number; onsets: number[] };
export const CELLS = {
  q: { abc: "B4", beats: 1, onsets: [0] },
  rest: { abc: "z4", beats: 1, onsets: [] },
  half: { abc: "B8", beats: 2, onsets: [0] },
  ee: { abc: "B2B2", beats: 1, onsets: [0, 0.5] },
  re: { abc: "z2B2", beats: 1, onsets: [0.5] },
  ssss: { abc: "BBBB", beats: 1, onsets: [0, 0.25, 0.5, 0.75] },
  ess: { abc: "B2BB", beats: 1, onsets: [0, 0.5, 0.75] },
  sse: { abc: "BBB2", beats: 1, onsets: [0, 0.25, 0.5] },
  dotted: { abc: "B3B", beats: 1, onsets: [0, 0.75] },
  trip: { abc: "(3B2B2B2", beats: 1, onsets: [0, 1 / 3, 2 / 3] },
} satisfies Record<string, Cell>;
export type CellName = keyof typeof CELLS;

/** The levels, easiest first: what each hand's line is made of. */
export const TWO_LEVELS: { name: string; detail: string; right: CellName[]; left: CellName[] }[] = [
  { name: "Quarters and halves", detail: "quarter, half, rest", right: ["q", "q", "half", "rest"], left: ["q", "q", "half", "rest"] },
  { name: "Eighths", detail: "two eighths on a beat", right: ["q", "ee", "ee", "half", "rest"], left: ["q", "ee", "half", "rest"] },
  { name: "Off the beat", detail: "an eighth rest first", right: ["q", "ee", "re", "rest"], left: ["q", "ee", "re", "half"] },
  { name: "Sixteenths", detail: "four, and eighth and two", right: ["q", "ee", "ssss", "ess", "sse"], left: ["q", "ee", "half", "rest"] },
  { name: "Dotted", detail: "dotted eighth and sixteenth", right: ["q", "ee", "dotted", "rest"], left: ["q", "ee", "dotted", "half"] },
  { name: "3 against 2", detail: "triplets over eighths", right: ["trip", "trip", "q"], left: ["ee", "ee", "q"] },
];
export const TWO_HANDS_TEMPOS = [50, 60, 72, 84, 96];
export const BAR_BEATS = 4;

export type Line = { cells: CellName[]; abc: string; onsets: number[] };
export type Pair = { right: Line; left: Line };

/** A bar of `BAR_BEATS` from the pool: a half only where two beats are left. */
export function makeLine(pool: CellName[], rand: () => number = Math.random): Line {
  const cells: CellName[] = [];
  let beat = 0;
  while (beat < BAR_BEATS) {
    // A rest a bar at most: a line of rests is not much to read.
    const fits = pool.filter((c) => CELLS[c].beats <= BAR_BEATS - beat && !(c === "rest" && cells.includes("rest")));
    const c = fits[Math.floor(rand() * fits.length)] ?? "q";
    cells.push(c);
    beat += CELLS[c].beats;
  }
  let at = 0;
  const onsets: number[] = [];
  for (const c of cells) {
    for (const o of CELLS[c].onsets) onsets.push(at + o);
    at += CELLS[c].beats;
  }
  return { cells, abc: cells.map((c) => CELLS[c].abc).join(" "), onsets };
}

/**
 * The two lines for a turn: each with two notes at least, and never the
 * same taps in both hands (that is one line played twice, not two; a half
 * and a quarter and rest tap alike, so it is the notes that are compared).
 */
export function makePair(level: number, rand: () => number = Math.random): Pair {
  const lv = TWO_LEVELS[level] ?? TWO_LEVELS[0]!;
  let pair: Pair = { right: makeLine(lv.right, rand), left: makeLine(lv.left, rand) };
  for (let k = 0; k < 40; k++) {
    if (pair.right.onsets.length >= 2 && pair.left.onsets.length >= 2 && pair.right.onsets.join() !== pair.left.onsets.join()) return pair;
    pair = { right: makeLine(lv.right, rand), left: makeLine(lv.left, rand) };
  }
  // Very unlikely: a fixed pair that is always two lines.
  return { right: { cells: ["ee", "q", "ee", "q"], abc: "B2B2 B4 B2B2 B4", onsets: [0, 0.5, 1, 2, 2.5, 3] }, left: { cells: ["half", "q", "q"], abc: "B8 B4 B4", onsets: [0, 2, 3] } };
}

/** The pair as one system of two one-line staves, R over L, 4/4. */
export function pairAbc(p: Pair): string {
  return [
    "X:1",
    "M:4/4",
    "L:1/16",
    "%%stretchlast 1",
    "%%staves [R L]",
    'V:R clef=perc stafflines=1 name="R"',
    'V:L clef=perc stafflines=1 name="L"',
    "K:C",
    `[V:R] ${p.right.abc} |]`,
    `[V:L] ${p.left.abc} |]`,
  ].join("\n");
}

/**
 * How far off a tap may be for a hand: the echo game's window, but under
 * half the shortest gap between that hand's notes, so a tap is never
 * nearer the wrong note.
 */
export function handWindowMs(onsets: number[], beatMs: number): number {
  let gap = BAR_BEATS;
  for (let i = 1; i < onsets.length; i++) gap = Math.min(gap, onsets[i]! - onsets[i - 1]!);
  return Math.max(40, Math.min(echoWindowMs(beatMs), 0.45 * gap * beatMs));
}

/** A bar graded: each hand against its own taps (ms from the bar's start, lag taken off). Clean when both are. */
export function gradeBar(p: Pair, beatMs: number, taps: { right: number[]; left: number[] }): { ok: boolean; right: EchoResult; left: EchoResult } {
  const one = (l: Line, t: number[]) => gradeEcho(l.onsets.map((o) => o * beatMs), t, handWindowMs(l.onsets, beatMs));
  const right = one(p.right, taps.right);
  const left = one(p.left, taps.left);
  return { ok: right.ok && left.ok, right, left };
}
