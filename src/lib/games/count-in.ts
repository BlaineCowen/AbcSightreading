/**
 * The count-in every timed game shows (Blaine, 15 December 2026: "on all
 * these, we need like an intro countdown: like 1, 2, ready, go"). The words
 * are the practice pages' own (src/lib/count-in.ts, countInWordsFor: numbers,
 * then Ready, Go); this is only which one is up at a moment of a game's
 * clock, given when its count-in starts and its beat length (any one clock).
 */
import { countInWordsFor } from "../count-in";

export const COUNT_BEATS = 4;

/** The words for a count-in of `beats` (a bar of 3 or 6 as well as 4). */
export const countWords = (beats: number = COUNT_BEATS): string[] => countInWordsFor(beats);

/** The word for `now`, or null before the count-in and once it is over. */
export function countWord(now: number, startSec: number, beatSec: number, beats: number = COUNT_BEATS): string | null {
  const k = Math.floor((now - startSec) / beatSec);
  const words = countWords(beats);
  return k >= 0 && k < words.length ? words[k]! : null;
}
