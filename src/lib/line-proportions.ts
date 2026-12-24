/**
 * How often each rhythm figure and each size of move comes in a Unison line:
 * the proportions of real sight-reading, and the reader's own "how often"
 * choice per figure (the Rhythm tab's advanced option).
 *
 * Measured on the twelve past TMEA Area melodies, 2014-2024
 * (notes/reference-pieces/tmea-area): half their notes are quarters, 2%
 * sixteenths, and they move by step 47%, a third 27%, a fourth 15%, a fifth
 * 6%, a sixth 4%, never further. Before this (4 December 2026) the generator
 * gave every selected figure about the same share of bars and every chord tone
 * in reach the same chance, so a line with sixteenths selected was 41%
 * sixteenths and one with an octave allowed leapt a sixth or more about seven
 * times in eight bars.
 *
 * The generator's defaults stay off: the page, the worksheets and the scripts
 * all ask for these through `unisonProportions`, so what is checked is what is
 * sent, and the regression snapshots (which call the generator directly) do
 * not move. TMEA keeps its own, stronger profile (tmea-presets.ts).
 */
import { rhythms as catalogue } from "../resources/rhythms";
import { containsRest } from "./selectable-rhythms";
import { phrasingFrom, type Phrasing } from "./unison-melody";

/**
 * Natural proportions for any selection: milder than TMEA's, since a
 * selection may be small and a figure selected has to keep coming up.
 * Figures not named stay at 1.
 */
export const NATURAL_RHYTHM_BIAS: Record<string, number> = {
  quarter: 2,
  dotQuarterEighth: 1.5,
  fourSixteenths: 0.3,
  eighthSixteenthSixteenth: 0.3,
  sixteenthSixteenthEighth: 0.3,
  sixteenthEighthSixteenth: 0.3,
  dotEighthSixteenth: 0.6,
  eighthRestEighth: 0.3,
  quarterRest: 0.3,
  halfRest: 0.3,
  wholeRest: 0.3,
  // 6/8: the beat notes most, sixteenths now and then.
  dotQuarter: 1.5,
  sixSixteenths: 0.3,
  twoSixteenthsTwoEighths: 0.5,
  eighthTwoSixteenthsEighth: 0.5,
  twoEighthsTwoSixteenths: 0.5,
  quarterTwoSixteenths: 0.5,
};

/**
 * Moves by size in diatonic steps, a repeat to a seventh and wider
 * (generateUnison `intervalWeights`). Steps and thirds most, a sixth rarely,
 * a seventh or an octave almost never - while the max skip still allows them.
 */
export const NATURAL_INTERVAL_WEIGHTS = [0.3, 1, 0.8, 0.5, 0.3, 0.15, 0.03, 0.03];

/** The reader's choice for a figure. Absent means Normal. */
export type RhythmFrequency = "less" | "more";
export const FREQUENCY_FACTOR: Record<RhythmFrequency, number> = { less: 0.3, more: 3 };

/** A saved or linked frequency map, cleaned: known figures, known values. */
export function rhythmFrequencyFrom(v: unknown): Record<string, RhythmFrequency> {
  const out: Record<string, RhythmFrequency> = {};
  if (!v || typeof v !== "object") return out;
  for (const [name, f] of Object.entries(v as Record<string, unknown>)) {
    if ((f === "less" || f === "more") && catalogue.some((r) => r.name === name)) out[name] = f;
  }
  return out;
}

/** For a settings link: "quarter:more,fourSixteenths:less". */
export const rhythmFrequencyParam = (f: Record<string, RhythmFrequency>) =>
  Object.entries(f).map(([n, v]) => `${n}:${v}`).join(",");

export const rhythmFrequencyFromParam = (s: string | null | undefined) =>
  rhythmFrequencyFrom(Object.fromEntries((s ?? "").split(",").map((p) => p.split(":")).filter((p) => p.length === 2)));

/** Where the exercise's settings came from, which decides the profile. */
export type UnisonSource = "free" | "ladder" | "course" | "nyssma" | "tmea";

export interface ProportionsInput {
  source: UnisonSource;
  /** Every rhythm selected, both meter kinds: the names the map covers. */
  selected: string[];
  rhythmOnly: boolean;
  /** Exact skips on (custom skip policy): its own shaping decides the moves. */
  exactSkips: boolean;
  /** A course step's note exercise turns rests down (curriculum/options.ts COURSE_REST_BIAS). */
  restBias?: number;
  /** The figures a ladder or course step introduces: never turned down. */
  focus?: string[];
  /** The reader's own choices, which win over everything else. */
  frequency?: Record<string, RhythmFrequency>;
  /** TMEA's own maps, when the source is TMEA. */
  tmeaRhythmBias?: Record<string, number>;
}

/**
 * What a Unison exercise sends the generator for its proportions:
 * `rhythmBias` (by figure name) and `intervalWeights` (or undefined, for the
 * generator's own behaviour).
 *
 * - Natural rhythm proportions: free settings and saved presets, ladder and
 *   course steps; not rhythm-only drills (there the figures are the lesson),
 *   not NYSSMA (its own measured shaping), and TMEA has its own.
 * - Natural moves: free settings and saved presets in Max skip mode only. A
 *   ladder or course step's skip size is what it teaches, and exact skips
 *   choose their own moves.
 * - A rest's course `restBias`, then a step's new figure (at least Normal),
 *   then the reader's Less or More on top.
 * - Beat flow (`beatFlow`) and a tune's shape (`phrasing`) on every sung
 *   line, whatever the source.
 */
export function unisonProportions(p: ProportionsInput): {
  rhythmBias?: Record<string, number>;
  intervalWeights?: number[];
  beatFlow?: boolean;
  phrasing?: Phrasing;
} {
  const natural = !p.rhythmOnly && (p.source === "free" || p.source === "ladder" || p.source === "course");
  const base = p.source === "tmea" ? p.tmeaRhythmBias ?? {} : natural ? NATURAL_RHYTHM_BIAS : {};
  const bias: Record<string, number> = {};
  const weights = new Map<string, number>();
  for (const name of p.selected) {
    let w = base[name] ?? 1;
    const r = catalogue.find((x) => x.name === name);
    if (typeof p.restBias === "number" && r && r.rest === true) w = p.restBias;
    weights.set(name, w);
  }
  // A step's new figure as strong as the strongest in the selection, so the
  // quarters turned up do not crowd it out. A new rest is not raised past
  // where it was: rests are punctuation, and a course step that brings one
  // in keeps it turned down (COURSE_REST_BIAS, 3 December 2026).
  const top = Math.max(1, ...[...weights].filter(([n]) => !isRestFigure(n)).map(([, w]) => w));
  for (const name of p.selected) {
    let w = weights.get(name)!;
    if (p.focus?.includes(name)) {
      // A new rest keeps its old share against the strongest figure: the
      // course's restBias (or Normal on the ladder) times that figure's boost.
      if (isRestFigure(name)) w = (catalogue.find((x) => x.name === name)?.rest === true && typeof p.restBias === "number" ? p.restBias : 1) * top;
      else w = Math.max(w, top);
    }
    const f = p.frequency?.[name];
    if (f) w *= FREQUENCY_FACTOR[f];
    if (w !== 1) bias[name] = w;
  }
  const moves = p.source === "free" && !p.rhythmOnly && !p.exactSkips;
  return {
    rhythmBias: Object.keys(bias).length ? bias : undefined,
    intervalWeights: moves ? [...NATURAL_INTERVAL_WEIGHTS] : undefined,
    // Every sung line weighs its figures by the beats before them (a beat note
    // after a sixteenth, an eighth rest after an easy beat, busy beats one at a
    // time: rhythm-generation.ts flowWeight). Not a rhythm-only drill.
    beatFlow: p.rhythmOnly ? undefined : true,
    // Every sung line is written as a tune (unison-melody.ts); a TMEA level as
    // its past melodies are, with nothing brought back.
    phrasing: p.rhythmOnly ? undefined : p.source === "tmea" ? "audition" : "tune",
  };
}

/** Whether a figure has a rest in it (eighth rest and eighth too), for the picker's notes. */
export const isRestFigure = (name: string) => {
  const r = catalogue.find((x) => x.name === name);
  return !!r && containsRest(r);
};

/**
 * Generator input from outside (the API passes params straight through):
 * numbers finite and in bounds, or dropped.
 */
export function cleanProportionParams(params: Record<string, any>): void {
  const num = (v: unknown, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
  if (params.rhythmBias !== undefined) {
    const m: Record<string, number> = {};
    if (params.rhythmBias && typeof params.rhythmBias === "object") {
      for (const [k, v] of Object.entries(params.rhythmBias)) {
        const n = num(v, 0.001, 20);
        if (n !== undefined) m[k] = n;
      }
    }
    params.rhythmBias = Object.keys(m).length ? m : undefined;
  }
  if (params.intervalWeights !== undefined) {
    const w = Array.isArray(params.intervalWeights) ? params.intervalWeights.slice(0, 16).map((v: unknown) => num(v, 0, 20)) : [];
    params.intervalWeights = w.length && w.every((v: number | undefined) => v !== undefined) && w.some((v: number) => v > 0) ? w : undefined;
  }
  if (params.beatFlow !== undefined && params.beatFlow !== true) params.beatFlow = undefined;
  if (params.phrasing !== undefined) params.phrasing = phrasingFrom(params.phrasing);
  for (const [k, lo, hi] of [["restBias", 0.001, 20], ["tieBias", 0.001, 50], ["centerPull", 0, 10]] as const) {
    if (params[k] !== undefined) params[k] = num(params[k], lo, hi);
  }
}

/**
 * The figures a ladder step's sung exercise reads for the first time: in this
 * step and in no earlier sung step. These are never turned down.
 */
export function ladderFocus(stepId: string | null, steps: { id: string; unison?: { rhythmOnly: boolean; selectedRhythms: string[] } }[]): string[] {
  const at = steps.findIndex((s) => s.id === stepId);
  const now = steps[at]?.unison;
  if (at < 0 || !now || now.rhythmOnly) return [];
  const before = new Set(steps.slice(0, at).flatMap((s) => (s.unison && !s.unison.rhythmOnly ? s.unison.selectedRhythms : [])));
  return now.selectedRhythms.filter((n) => !before.has(n));
}

/** The same for a course step's note exercise: figures no earlier note exercise of the course had. */
export function courseFocus(steps: { notes?: { rhythms: string[] } }[], index: number): string[] {
  const now = steps[index]?.notes;
  if (!now) return [];
  const before = new Set(steps.slice(0, index).flatMap((s) => s.notes?.rhythms ?? []));
  return now.rhythms.filter((n) => !before.has(n));
}
