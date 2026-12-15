/**
 * Two Hands: a two-line rhythm exercise, one line for each hand, read and
 * played like any sight-reading exercise (Blaine, 15 December 2026: "just
 * make it like regular sight reading ... customize the right hand and the
 * left hand ... one only half notes, one eighth notes ... What if I want to
 * play an eight-bar exercise?"). It began on 12 December as polyrhythms (3
 * against 2 is a preset now), then became a bar at a time on 15 December.
 *
 * The right hand reads the top line on J, the left the bottom line on F.
 * Each hand's rhythms are chosen (presets, or Customize: any of CELLS for
 * each hand); the exercise is 1, 2, 4 or 8 bars of 4/4, counted in once, and
 * graded once played: each note hit or missed, and taps where there is no
 * note.
 *
 * Pure: the cells, the presets, an exercise, its ABC, and the grading.
 */
import { echoWindowMs, gradeEcho, type EchoResult } from "./echo";

/** A beat or more of rhythm: ABC at L:1/16 (a quarter is 4), and its notes in beats from its start. */
export type Cell = { abc: string; beats: number; onsets: number[]; rest?: boolean };
const CELL_TABLE = {
  whole: { abc: "B16", beats: 4, onsets: [0] },
  half: { abc: "B8", beats: 2, onsets: [0] },
  q: { abc: "B4", beats: 1, onsets: [0] },
  ee: { abc: "B2B2", beats: 1, onsets: [0, 0.5] },
  re: { abc: "z2B2", beats: 1, onsets: [0.5] },
  ssss: { abc: "BBBB", beats: 1, onsets: [0, 0.25, 0.5, 0.75] },
  ess: { abc: "B2BB", beats: 1, onsets: [0, 0.5, 0.75] },
  sse: { abc: "BBB2", beats: 1, onsets: [0, 0.25, 0.5] },
  dotted: { abc: "B3B", beats: 1, onsets: [0, 0.75] },
  trip: { abc: "(3B2B2B2", beats: 1, onsets: [0, 1 / 3, 2 / 3] },
  rest: { abc: "z4", beats: 1, onsets: [], rest: true },
  halfRest: { abc: "z8", beats: 2, onsets: [], rest: true },
} satisfies Record<string, Cell>;
export type CellName = keyof typeof CELL_TABLE;
export const CELLS: Record<CellName, Cell> = CELL_TABLE;
export const CELL_NAMES = Object.keys(CELLS) as CellName[];
/** Each cell's name for people (and screen readers). */
export const CELL_LABELS: Record<CellName, string> = {
  whole: "Whole note",
  half: "Half note",
  q: "Quarter note",
  ee: "Two eighths",
  re: "Eighth rest, eighth",
  ssss: "Four sixteenths",
  ess: "Eighth, two sixteenths",
  sse: "Two sixteenths, eighth",
  dotted: "Dotted eighth, sixteenth",
  trip: "Triplet eighths",
  rest: "Quarter rest",
  halfRest: "Half rest",
};

/** Presets, easiest first: each hand's cells. Customize starts from the one chosen. */
export const TWO_PRESETS: { name: string; detail: string; right: CellName[]; left: CellName[] }[] = [
  { name: "Quarters over halves", detail: "right quarters, left halves", right: ["q", "rest"], left: ["half", "whole"] },
  { name: "Quarters and halves", detail: "both hands, with rests", right: ["q", "half", "rest"], left: ["q", "half", "rest"] },
  { name: "Eighths over quarters", detail: "right eighths, left quarters", right: ["q", "ee"], left: ["q", "half", "rest"] },
  { name: "Eighths both hands", detail: "and off the beat", right: ["q", "ee", "re", "rest"], left: ["q", "ee", "half"] },
  { name: "Sixteenths", detail: "right sixteenths, left eighths", right: ["q", "ee", "ssss", "ess", "sse"], left: ["q", "ee", "half", "rest"] },
  { name: "Dotted", detail: "dotted eighth and sixteenth", right: ["q", "ee", "dotted", "rest"], left: ["q", "ee", "half"] },
  { name: "3 against 2", detail: "triplets over eighths", right: ["trip", "q"], left: ["ee", "q"] },
];
export const TWO_HANDS_TEMPOS = [50, 60, 72, 84, 96];
export const BAR_OPTIONS = [1, 2, 4, 8];
export const BAR_BEATS = 4;

/** A hand's cells can make music: one with a note at least. */
export const playable = (cells: CellName[]) => cells.some((c) => !CELLS[c].rest);

export type Bar = { cells: CellName[]; abc: string; onsets: number[] };
export type Exercise = { bars: number; right: Bar[]; left: Bar[] };

/**
 * A bar of `BAR_BEATS` from the cells: a cell only where it fits, and one
 * rest a bar at most while something else fits (a bar of rests is not much
 * to read).
 */
export function makeBar(pool: CellName[], rand: () => number = Math.random): Bar {
  const cells: CellName[] = [];
  let beat = 0;
  while (beat < BAR_BEATS) {
    const fits = pool.filter((c) => CELLS[c].beats <= BAR_BEATS - beat);
    const restUsed = cells.some((c) => CELLS[c].rest);
    const sounding = fits.filter((c) => !(restUsed && CELLS[c].rest));
    const from = sounding.length ? sounding : fits.length ? fits : (["q"] as CellName[]);
    const c = from[Math.floor(rand() * from.length)]!;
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

/** A hand's notes across the exercise, in beats from its first beat. */
export const onsetsOf = (bars: Bar[]) => bars.flatMap((b, k) => b.onsets.map((o) => o + k * BAR_BEATS));

/**
 * An exercise of `bars` bars: each hand from its own cells. A hand plays at
 * least one note, and the two hands differ where they can (cells the same
 * for both, and few, may make them alike: then they are).
 */
export function makeExercise(right: CellName[], left: CellName[], bars: number, rand: () => number = Math.random): Exercise {
  const one = (): Exercise => ({ bars, right: Array.from({ length: bars }, () => makeBar(right, rand)), left: Array.from({ length: bars }, () => makeBar(left, rand)) });
  let ex = one();
  for (let k = 0; k < 40; k++) {
    const r = onsetsOf(ex.right), l = onsetsOf(ex.left);
    if (r.length && l.length && r.join() !== l.join()) return ex;
    ex = one();
  }
  return ex;
}

/** The exercise as systems of two one-line staves, R over L, `perLine` bars to a line. */
export function exerciseAbc(ex: Exercise, perLine = 4): string {
  const lines: string[] = [];
  for (let from = 0; from < ex.bars; from += perLine) {
    const to = Math.min(ex.bars, from + perLine);
    const end = to === ex.bars ? " |]" : " |";
    lines.push(`[V:R] ${ex.right.slice(from, to).map((b) => b.abc).join(" | ")}${end}`);
    lines.push(`[V:L] ${ex.left.slice(from, to).map((b) => b.abc).join(" | ")}${end}`);
  }
  return [
    "X:1",
    "M:4/4",
    "L:1/16",
    "%%staves [R L]",
    'V:R clef=perc stafflines=1 name="R"',
    'V:L clef=perc stafflines=1 name="L"',
    "K:C",
    ...lines,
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

export type HandResult = EchoResult & { hit: number; total: number };
/** The exercise graded: each hand against its own taps (ms from the first beat, lag taken off). */
export function gradeExercise(ex: Exercise, beatMs: number, taps: { right: number[]; left: number[] }): { right: HandResult; left: HandResult; percent: number; cleanBars: number } {
  const one = (bars: Bar[], t: number[]): HandResult => {
    const on = onsetsOf(bars);
    const r = gradeEcho(on.map((o) => o * beatMs), t, handWindowMs(on, beatMs));
    return { ...r, hit: r.marks.filter((m) => m.tapMs !== null).length, total: on.length };
  };
  const right = one(ex.right, taps.right);
  const left = one(ex.left, taps.left);
  const total = right.total + left.total;
  const wrong = total - right.hit - left.hit + right.extras.length + left.extras.length;
  const percent = total ? Math.max(0, Math.round((100 * (total - wrong)) / total)) : 0;
  // A bar is clean when every note in it was hit and no tap fell in it without a note.
  const barMs = BAR_BEATS * beatMs;
  let cleanBars = 0;
  for (let k = 0; k < ex.bars; k++) {
    const inBar = (ms: number) => ms >= k * barMs && ms < (k + 1) * barMs;
    const ok = (r: HandResult) => r.marks.every((m) => !inBar(m.onsetMs) || m.tapMs !== null) && !r.extras.some(inBar);
    if (ok(right) && ok(left)) cleanBars++;
  }
  return { right, left, percent, cleanBars };
}
