/**
 * Tempo Climb (12 December 2026, from the ideas Blaine liked on another
 * practice site's games page): a line of notes on the staff and a click; a
 * beat for each note, and each note must be named (letters or solfège)
 * before its beat is over. Every note named right, the tempo goes up
 * CLIMB_BPM; a wrong name, or a beat that passes unnamed, ends the run. The
 * score is the notes named. Reading one note ahead is allowed (the cursor's
 * note and the next), as reading ahead is the skill.
 *
 * The notes, clefs, keys and names are Note Rain's (note-rain.ts): its levels,
 * its weighted pick, its letters and movable do. Pure: the tempo, the lines,
 * which note may be answered now and when a beat is missed.
 */
import { abcOf, pickStep } from "./note-rain";
import type { Clef, RainKey } from "./note-rain";

/** Each note named right, this much faster. */
export const CLIMB_BPM = 2;
/** No faster than this, however long the run. */
export const CLIMB_TOP_BPM = 220;
export const CLIMB_TEMPOS = [40, 50, 60, 72, 84];
/** Notes on a line: two bars of four. */
export const LINE_NOTES = 8;

/** The tempo after `named` notes, from `start`. */
export const climbBpm = (start: number, named: number) => Math.min(CLIMB_TOP_BPM, start + named * CLIMB_BPM);

/** A line of notes from the pool: Note Rain's pick (a missed note comes back more), never the same twice running. */
export function makeLine(pool: number[], weights: Record<number, number>, last: number | null, rand: () => number = Math.random): number[] {
  const out: number[] = [];
  let prev = last;
  for (let i = 0; i < LINE_NOTES; i++) {
    prev = pickStep(pool, weights, prev, rand);
    out.push(prev);
  }
  return out;
}

/** The line as ABC for abcjs: quarter notes, two bars, in the round's key and clef. */
export function lineAbc(steps: number[], clef: Clef, key: RainKey = "C"): string {
  const notes = steps.map(abcOf);
  const bars: string[] = [];
  for (let i = 0; i < notes.length; i += 4) bars.push(notes.slice(i, i + 4).map((n) => `${n}2`).join(" "));
  // abcOf writes whole notes at L:1/1; here L:1/8, so "2" is a quarter.
  return `X:1\nM:4/4\nL:1/8\nK:${key} clef=${clef}\n${bars.join(" | ")} |]`;
}

/**
 * How early or late a note may be named, as a share of a beat each side of
 * it (Blaine, 15 December 2026: the box "should indicate the area where it's
 * acceptable to hit the correct note early or late. It shouldn't be able to
 * fit 2 notes in it"). Under half a beat, so the window never holds two.
 */
export const CLIMB_SLACK = 0.4;

/**
 * The beats are booked one at a time, each as long as the tempo is when it
 * starts, so `beatAt[i]` (when note i's beat starts, on the run's clock) is
 * known from the beat before it on.
 *
 * Which note may be answered now: the first not yet named, once its beat is
 * at most CLIMB_SLACK of a beat (`beatSec`, the beat now) away. Null before.
 */
export function answerable(beatAt: number[], named: number, now: number, beatSec: number, slack = CLIMB_SLACK): number | null {
  const at = beatAt[named];
  return at !== undefined && now >= at - slack * beatSec ? named : null;
}

/** The note whose window is over without its name (the run ends there), or null: CLIMB_SLACK of its own beat after it. */
export function missedAt(beatAt: number[], named: number, now: number, grace = 0.06, slack = CLIMB_SLACK): number | null {
  const at = beatAt[named];
  const next = beatAt[named + 1];
  return at !== undefined && next !== undefined && now > at + slack * (next - at) + grace ? named : null;
}

/**
 * Where the music is, in beats (the endless staff, Blaine, 15 December 2026:
 * a new line every eight notes gave no time to look at it; "continuously
 * flowing ... from left to right, and it's auto-generating as it goes").
 * Note i's beat runs from `beatAt[i]` to `beatAt[i + 1]`, so the position is
 * i plus how far through that beat `now` is. Before the first beat (the
 * count-in) it is negative, at the first beat's length. The staff slides by
 * this, so each note crosses the "now" band exactly during its own beat,
 * whatever the tempo.
 */
export function beatPosAt(beatAt: number[], now: number, firstBeatSec: number): number {
  const first = beatAt[0];
  if (first === undefined) return 0;
  if (now < first) return (now - first) / firstBeatSec;
  for (let i = beatAt.length - 2; i >= 0; i--) {
    const a = beatAt[i]!, b = beatAt[i + 1]!;
    if (now >= a) return i + Math.min(1, (now - a) / (b - a));
  }
  return beatAt.length - 1;
}
