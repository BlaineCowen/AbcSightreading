/**
 * Two Hands (12 December 2026, from the ideas Blaine liked on another practice
 * site's games page): a polyrhythm, one hand on each key. The right hand taps
 * `right` even notes in a beat while the left taps `left` (3 against 2: the
 * right hand's triplets over the left's eighths). Learn each hand on its
 * own, then both together; each is a run, one miss ends it, and the score is
 * the beats in a row played clean.
 *
 * Pure: the ratios, when each hand's notes fall in a beat, how far off a tap
 * may be, and the beat drawn as two one-line staves (R over L).
 */
import { gradeEcho, type EchoResult } from "./echo";

export type Ratio = { right: number; left: number };
/** The levels, easiest first. */
export const RATIOS: Ratio[] = [
  { right: 2, left: 1 },
  { right: 3, left: 2 },
  { right: 2, left: 3 },
  { right: 4, left: 3 },
  { right: 3, left: 4 },
];
export const ratioName = (r: Ratio) => `${r.right} against ${r.left}`;
export type Hands = "right" | "left" | "both";
/** One hand alone is learnt after this many clean beats in a row; then the next step. Both hands run on. */
export const HAND_GOAL = 8;
/** Beats a minute: one beat holds the whole pattern. */
export const TWO_HANDS_TEMPOS = [40, 50, 60, 72];

/** A hand's notes in one beat, ms from the beat: `n` evenly spaced. */
export const handOnsets = (n: number, beatMs: number) => Array.from({ length: n }, (_, k) => (k * beatMs) / n);

/**
 * How far off a tap may be: 30% of the gap between that hand's own notes,
 * 50 to 120 ms. Each hand is graded on its own, so the other hand's notes
 * close by are no trap.
 */
export const twoHandsWindowMs = (n: number, beatMs: number) => Math.max(50, Math.min(120, (0.3 * beatMs) / n));

/** One beat graded: the hands asked for, each against its own taps (ms from the beat, lag taken off). */
export function gradeBeat(r: Ratio, hands: Hands, beatMs: number, taps: { right: number[]; left: number[] }): { ok: boolean; right: EchoResult | null; left: EchoResult | null } {
  const one = (n: number, t: number[]) => gradeEcho(handOnsets(n, beatMs), t, twoHandsWindowMs(n, beatMs));
  const right = hands === "left" ? null : one(r.right, taps.right);
  const left = hands === "right" ? null : one(r.left, taps.left);
  // A hand not asked for must keep still: a tap there is a wrong note.
  const stray = (hands === "right" && taps.left.length > 0) || (hands === "left" && taps.right.length > 0);
  return { ok: !stray && (right?.ok ?? true) && (left?.ok ?? true), right, left };
}

/** One hand's beat in ABC at L:1/16 (a quarter is 4): 2 eighths, a triplet, 4 sixteenths, a quintuplet. */
function handAbc(n: number): string {
  if (n === 1) return "B4";
  if (n === 2) return "B2B2";
  if (n === 4) return "BBBB";
  if (n === 3) return "(3B2B2B2";
  return `(${n}${"B".repeat(n)}`;
}

/** `beats` beats of the pattern as two one-line staves, R over L. */
export function twoHandsAbc(r: Ratio, beats = 2): string {
  const line = (n: number) => Array.from({ length: beats }, () => handAbc(n)).join(" ");
  return [
    "X:1",
    `M:${beats}/4`,
    "L:1/16",
    "%%staves [R L]",
    'V:R clef=perc stafflines=1 name="R"',
    'V:L clef=perc stafflines=1 name="L"',
    "K:C",
    `[V:R] ${line(r.right)} |]`,
    `[V:L] ${line(r.left)} |]`,
  ].join("\n");
}
