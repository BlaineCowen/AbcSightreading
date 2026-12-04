/**
 * "First measure will be all quarter notes, unless 6/8 [will be all eighth
 * notes]" - TMEA's All-State sight-reading levels (tmea-presets.ts). The
 * rhythm is drawn as usual and its first bar replaced by one note a beat (a
 * quarter; in 6/8 three eighths a beat), so the rest of the line, and the
 * cadences, are untouched. Tests: tests/unit/tmea-presets.test.ts.
 */
import { rhythms as catalogue } from "../resources/rhythms";
import { expand } from "./compound-rhythm";
import type { RhythmWithPattern } from "./types";

export function beatsFirstBar(rhythm: RhythmWithPattern[], tsPerMeasure: number, compound: boolean): RhythmWithPattern[] {
  let sum = 0;
  let cut = -1;
  /** What a note tied over the first barline leaves in bar 2, written there as a plain note. */
  let spill: RhythmWithPattern[] = [];
  for (let i = 0; i < rhythm.length; i++) {
    sum += rhythm[i].totalValue;
    if (sum === tsPerMeasure) {
      cut = i + 1;
      break;
    }
    if (sum > tsPerMeasure) {
      // A note tied over the barline (TMEA Level III on): bar 1 becomes beats
      // as always, and the part past the barline a note of its own length.
      const over = catalogue.find(
        (r) => !r.pattern && !r.rest && r.totalValue === sum - tsPerMeasure && (r.meterKind ?? "simple") === (compound ? "compound" : "simple")
      ) ?? catalogue.find((r) => !r.pattern && !r.rest && r.totalValue === sum - tsPerMeasure);
      if (!over) return rhythm;
      spill = expand(over);
      cut = i + 1;
      break;
    }
  }
  if (cut < 0 || (cut >= rhythm.length && !spill.length)) return rhythm; // a one-bar exercise keeps its cadence
  const figure = catalogue.find((r) => r.name === (compound ? "threeEighths" : "quarter"));
  if (!figure) return rhythm;
  const bar = Array.from({ length: Math.round(tsPerMeasure / figure.totalValue) }, () => expand(figure)).flat();
  return [...bar, ...spill, ...rhythm.slice(cut)];
}
