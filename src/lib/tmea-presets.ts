/**
 * TMEA All-State Voice sight-reading levels I-IV: the "Path to All-State"
 * audition rounds (Texas Music Educators Association, "Sightreading Levels",
 * updated 21 July 2025; https://www.tmea.org/wp-content/uploads/Region_Admin/
 * Sightreading/Vocal_Sightreading_Levels_2025.pdf). Unison presets, like the
 * NYSSMA levels (nyssma-presets.ts), and a set a teacher subscribes to
 * (curriculum/catalogue.ts).
 *
 *   I    HS District round, or honor choir: 2/4, 4/4; intervals to a 4th
 *   II   HS Region round: + 3/4; intervals to a 5th
 *   III  HS Pre-Area round: + 6/8; any interval to an octave; + dotted
 *        eighths, sixteenths, simple syncopation, tied notes
 *   IV   HS Area round (selection to All-State): + fi and si (raised 4th
 *        and 5th)
 *
 * Unlike NYSSMA, the chart sets the keys and the range per voice part, so a
 * level is four presets: Soprano, Alto, Tenor, Bass. The first measure is all
 * quarter notes (all eighths in 6/8), and the length follows the meter.
 * Matches what Sight Reading Factory's Texas All-State levels write (checked
 * 8 October 2026, levels 1, 3 and 4, soprano).
 *
 * Made easier to sing in unison (Blaine, 4 December 2026): each part's top
 * note is two steps under the chart's, and the line keeps to the middle of
 * the range (TMEA_CENTER_PULL); the eighth rest and eighth comes up a quarter
 * as often and the dotted figures more (TMEA_RHYTHM_BIAS); and Levels III-IV
 * tie notes across the barline, as the chart allows ("tied note values").
 * Tied notes were off until then (Blaine, October: never seen in an audition).
 */
import { drawWeighted } from "./unison-pools";
import { ALL_LAND_ON, policyFor, type SkipSettings } from "./skip-settings";
import { meterKindOf, timeSignatureFor } from "./meter";
import { selectableCompoundRhythms, selectableRhythms } from "./selectable-rhythms";

export type TmeaPart = "Soprano" | "Alto" | "Tenor" | "Bass";

export interface TmeaLevel {
  /** Stable: stored as the active level and in class progress. Never rename. */
  id: string;
  label: string;
  short: string;
  summary: string;
  level: 1 | 2 | 3 | 4;
  part: TmeaPart;
  keys: string[];
  /** Every meter the round may use; simple and 6/8 together from Level III. */
  meters: string[];
  /** Bars by meter (the chart's lengths). */
  measuresByMeter: Record<string, number>;
  /** The written range, noteArray indices (14 is middle C): the chart's, with the top two steps lower. */
  range: { min: number; max: number };
  clef: "treble" | "treble-8" | "bass";
  /** Simple-meter figures, and 6/8's. */
  rhythms: string[];
  compoundRhythms: string[];
  /** Largest interval, in diatonic steps (3 a 4th, 4 a 5th, 7 an octave). */
  maxSkip: number;
  /** Raised degrees (1-based): Level IV's fi and si. */
  sharpDegrees: number[];
  bpm: number;
  /** Notes tied across the barline: the chart's "tied note values", Level III on. */
  ties: boolean;
}

/**
 * Level IV's fi and si are allowed, not drilled: one exercise in three
 * carries one of them, once (generateUnison `alteredDraw`). None of the twelve
 * past Area melodies has an accidental; uncapped, the generator's drill
 * setting wrote about four an exercise (Blaine, 10 December 2026).
 */
export const TMEA_ALTERED_DRAW = { chance: 1 / 3, max: 1 } as const;

/**
 * Rhythm figures turned up or down by name (rhythm-generation weightBias).
 * The eighth rest and eighth came as often as a plain eighth pair, about four
 * an exercise; the dotted figures are what the rounds test.
 */
export const TMEA_RHYTHM_BIAS: Record<string, number> = {
  quarter: 4,
  dotQuarterEighth: 2.5,
  dotHalf: 1,
  // The past Area melodies (2014-2024) have a dotted eighth and sixteenth in
  // three of twelve, and no other sixteenths; ours were 41% sixteenths.
  dotEighthSixteenth: 0.4,
  fourSixteenths: 0.05,
  eighthSixteenthSixteenth: 0.05,
  sixteenthSixteenthEighth: 0.05,
  // A rest inside the line: one in twelve past melodies.
  eighthRestEighth: 0.1,
  quarterRest: 0.15,
};

/**
 * Moves by size, diatonic steps from a repeat to a seventh and up
 * (generateUnison intervalWeights): the past Area melodies move by step 47%,
 * a third 27%, a fourth 15%, a fifth 6%, a sixth 4%, and never further.
 */
export const TMEA_INTERVAL_WEIGHTS = [0.3, 1, 0.8, 0.5, 0.25, 0.15, 0.02, 0.02];

/**
 * How often each meter is drawn. The chart allows 2/4, 3/4 and 4/4, and 6/8
 * from Level III, but ten of the twelve past Area melodies are in 4/4, the two
 * 3/4 ones are examples, and none is in 2/4 or 6/8. Drawn evenly until 10
 * December 2026, a quarter of Level III-IV exercises were 6/8 (Blaine: "I
 * haven't seen one"). Now about 70% 4/4, 20% 3/4, 5% each 2/4 and 6/8, among
 * the meters the level (or the teacher) has on.
 */
export const TMEA_METER_WEIGHTS: Readonly<Record<string, number>> = { "4/4": 0.7, "3/4": 0.2, "2/4": 0.05, "6/8": 0.05 };

/** A TMEA exercise's meter, weighted toward the past rounds. */
export const drawTmeaMeter = (pool: readonly string[], random: () => number = Math.random) =>
  drawWeighted(pool, TMEA_METER_WEIGHTS, 0.05, random);

/**
 * The largest move inside a short-note figure (generateUnison maxEighthSkip,
 * maxSixteenthSkip; diatonic, 1 a step). In the past Area melodies two eighths
 * in one beat move a step 28 times, a third 8, a fourth 4, never further, and
 * every sixteenth steps. Before this (10 December 2026) a pair could leap a
 * sixth or a seventh, which reads as hard as anything in the round.
 */
export const TMEA_SHORT_CAPS = { maxEighthSkip: 3, maxSixteenthSkip: 1 } as const;

/** With ties on (Level III on), how much likelier a note that runs over the barline is (generateUnison tieBias). */
export const TMEA_TIE_BIAS = 2;

/** How hard the line keeps to the middle of the range (generateUnison centerPull). */
export const TMEA_CENTER_PULL = 2.5;


// noteArray indices: C2 0, C3 7, C4 14, C5 21, C6 28.
const N = { G2: 4, C3: 7, D3: 8, E3: 9, G3: 11, A3: 12, C4: 14, D4: 15, E4: 16, G4: 18, D5: 22, E5: 23, G5: 25 };

const KEYS: Record<1 | 2 | 3 | 4, Record<TmeaPart, string[]>> = {
  1: { Soprano: ["F", "G"], Alto: ["C", "D"], Tenor: ["F", "G"], Bass: ["C", "D"] },
  2: { Soprano: ["E", "F", "G"], Alto: ["C", "D", "Eb"], Tenor: ["E", "F", "G"], Bass: ["C", "D", "Eb"] },
  3: { Soprano: ["Eb", "E", "F", "G"], Alto: ["Bb", "C", "D", "Eb"], Tenor: ["Eb", "E", "F", "G"], Bass: ["Bb", "C", "D", "Eb"] },
  4: { Soprano: ["Eb", "E", "F", "G"], Alto: ["Bb", "C", "D", "Eb"], Tenor: ["Eb", "E", "F", "G"], Bass: ["Bb", "C", "D", "Eb"] },
};
// The chart: Levels I-II Alto A3-D5, Tenor E3-G4, Bass G2-D4; III-IV Alto to Eb5, Tenor from D3,
// Bass to Eb4 (E in the index: the key's flat spells it). Soprano C4-G5 throughout.
// Written here with each top note two steps lower (Blaine, 4 December 2026): Soprano to E5,
// Alto to B4 (C5 at III-IV), Tenor to E4, Bass to B3 (C4 at III-IV).
const TOP_DROP = 2;
const CHART_RANGES: Record<"low" | "high", Record<TmeaPart, { min: number; max: number }>> = {
  low: { Soprano: { min: N.C4, max: N.G5 }, Alto: { min: N.A3, max: N.D5 }, Tenor: { min: N.E3, max: N.G4 }, Bass: { min: N.G2, max: N.D4 } },
  high: { Soprano: { min: N.C4, max: N.G5 }, Alto: { min: N.A3, max: N.E5 }, Tenor: { min: N.D3, max: N.G4 }, Bass: { min: N.G2, max: N.E4 } },
};
const RANGES = Object.fromEntries(
  Object.entries(CHART_RANGES).map(([k, parts]) => [
    k,
    Object.fromEntries(Object.entries(parts).map(([p, r]) => [p, { min: r.min, max: r.max - TOP_DROP }])),
  ])
) as typeof CHART_RANGES;
/** The chart's own range for a part (Levels I-II or III-IV), before the top is lowered: the voice pills take I-II's (readers.ts). */
export const tmeaChartRange = (level: 1 | 2 | 3 | 4, part: TmeaPart) => ({ ...CHART_RANGES[level >= 3 ? "high" : "low"][part] });
const CLEF: Record<TmeaPart, TmeaLevel["clef"]> = { Soprano: "treble", Alto: "treble", Tenor: "treble-8", Bass: "bass" };

// Whole, half, quarter, eighth notes, dotted quarters, dotted halves, quarter and eighth rests.
const RHYTHMS_I = ["whole", "half", "quarter", "eighthEighth", "dotQuarterEighth", "dotHalf", "quarterRest", "eighthRestEighth"];
// + dotted eighths, sixteenths, simple syncopation.
const RHYTHMS_III = [...RHYTHMS_I, "dotEighthSixteenth", "fourSixteenths", "eighthSixteenthSixteenth", "sixteenthSixteenthEighth", "eighthQuarterEighth"];
const COMPOUND_III = [
  "dotQuarter", "dotHalfCompound", "threeEighths", "quarterEighth", "eighthQuarter", "quarterEighthRest",
  "sixSixteenths", "twoSixteenthsTwoEighths", "eighthTwoSixteenthsEighth", "twoEighthsTwoSixteenths", "quarterTwoSixteenths",
];

const ROUND: Record<1 | 2 | 3 | 4, string> = {
  1: "HS District round",
  2: "HS Region round",
  3: "HS Pre-Area round",
  4: "HS Area round",
};
const ROMAN = ["I", "II", "III", "IV"];

function level(n: 1 | 2 | 3 | 4, part: TmeaPart): TmeaLevel {
  const upper = n >= 3;
  const meters = n === 1 ? ["4/4", "2/4"] : n === 2 ? ["4/4", "3/4", "2/4"] : ["4/4", "3/4", "2/4", "6/8"];
  // The chart: about 8-12 bars of 2/4 and 8 of 4/4 at I-II (3/4, unstated at II, like 2/4);
  // about 16 of 2/4, 12 of 3/4, 8 of 4/4 and 6/8 at III-IV.
  const measuresByMeter: Record<string, number> = upper
    ? { "2/4": 16, "3/4": 12, "4/4": 8, "6/8": 8 }
    : { "2/4": 12, "3/4": 12, "4/4": 8 };
  const keys = KEYS[n][part];
  return {
    id: `tmea-voice-${n}-${part.toLowerCase()}`,
    label: `TMEA All-State Level ${ROMAN[n - 1]} · ${part}`,
    short: `Level ${ROMAN[n - 1]} · ${part}`,
    summary: `${ROUND[n]} · ${keys.join(", ")} · ${meters.join(", ")} · ${n === 1 ? "to a 4th" : n === 2 ? "to a 5th" : "to an octave"}${n === 4 ? " · fi, si" : ""}`,
    level: n,
    part,
    keys,
    meters,
    measuresByMeter,
    range: { ...RANGES[upper ? "high" : "low"][part] },
    clef: CLEF[part],
    rhythms: upper ? RHYTHMS_III : RHYTHMS_I,
    compoundRhythms: upper ? COMPOUND_III : [],
    maxSkip: n === 1 ? 3 : n === 2 ? 4 : 7,
    sharpDegrees: n === 4 ? [4, 5] : [],
    bpm: 72,
    ties: upper,
  };
}

const PARTS: TmeaPart[] = ["Soprano", "Alto", "Tenor", "Bass"];
export const tmeaVoiceLevels: TmeaLevel[] = ([1, 2, 3, 4] as const).flatMap((n) => PARTS.map((p) => level(n, p)));
export const tmeaById: Record<string, TmeaLevel> = Object.fromEntries(tmeaVoiceLevels.map((l) => [l.id, l]));

/**
 * The levels as a teacher picks them: four, the voice part coming from the
 * instrument pill (readers.ts), so a level is one preset and one class
 * check mark for every part. The per-part entries above are what each part
 * reads (keys, range, clef); their ids, the presets' first form, still open
 * as their level with the part set (`tmeaLevelOf`).
 */
export interface TmeaChoice {
  /** Stable: "tmea-voice-2". Stored as the active level and in class progress. Never rename. */
  id: string;
  label: string;
  short: string;
  summary: string;
  level: 1 | 2 | 3 | 4;
}

export const TMEA_LEVELS: TmeaChoice[] = ([1, 2, 3, 4] as const).map((n) => {
  const soprano = tmeaVoiceLevels.find((l) => l.level === n && l.part === "Soprano")!;
  return {
    id: `tmea-voice-${n}`,
    label: `TMEA All-State Level ${ROMAN[n - 1]}`,
    short: `Level ${ROMAN[n - 1]}`,
    // The round, meters and interval; keys and range are the part's.
    summary: [ROUND[n], soprano.meters.join(", "), n === 1 ? "to a 4th" : n === 2 ? "to a 5th" : "to an octave", ...(n === 4 ? ["fi, si"] : [])].join(" · "),
    level: n,
  };
});

export const TMEA_PARTS: TmeaPart[] = ["Soprano", "Alto", "Tenor", "Bass"];

/** A level id, new or a per-part one of the first form: its level, and the part when the id names one. */
export function tmeaLevelOf(id: string): { level: TmeaChoice; part: TmeaPart | null } | null {
  const m = /^tmea-voice-([1-4])(?:-(soprano|alto|tenor|bass))?$/.exec(id);
  if (!m) return null;
  const part = m[2] ? ((m[2][0].toUpperCase() + m[2].slice(1)) as TmeaPart) : null;
  return { level: TMEA_LEVELS[Number(m[1]) - 1], part };
}

/** What one part reads at a level. */
export const tmeaPartLevel = (level: number, part: TmeaPart): TmeaLevel =>
  tmeaVoiceLevels.find((l) => l.level === level && l.part === part)!;

/** Max skip, not a list of skips: the chart gives a largest interval. */
export const tmeaSkips = (): SkipSettings => ({ exactOn: false, patterns: [], extraSkips: [], landOn: [...ALL_LAND_ON] });

/** The level's length in a meter. */
export const tmeaMeasures = (l: TmeaLevel, meter: string): number => l.measuresByMeter[meter] ?? 8;

/**
 * What the Unison page sends createNewSr for this level, in one key and
 * meter - for the scripts and tests, so they generate what the page does.
 */
export function tmeaGenerationParams(l: TmeaLevel, opts: { key: string; meter: string }): Record<string, unknown> {
  const compound = meterKindOf(opts.meter) === "compound";
  const names = compound ? l.compoundRhythms : l.rhythms;
  const pool = compound ? selectableCompoundRhythms : selectableRhythms;
  return {
    bpm: l.bpm, tempo: l.bpm, clef: l.clef, selectedClef: l.clef,
    timeSig: timeSignatureFor(opts.meter), selectedTimeSignature: opts.meter,
    measures: tmeaMeasures(l, opts.meter),
    maxSkip: policyFor(l.maxSkip, tmeaSkips()),
    range: { ...l.range },
    rhythms: pool.filter((r) => names.includes(r.name)),
    selectedRhythms: names,
    scaleDegrees: [1, 2, 3, 4, 5, 6, 7], selectedSharpDegrees: l.sharpDegrees, selectedFlatDegrees: [],
    key: opts.key, showSolfege: true, lyricSystem: "movable", rhythmOnly: false,
    showRhythmSyllables: true, syllableSystemId: "kodaly",
    allowTiesAcrossBarline: l.ties,
    rhythmBias: TMEA_RHYTHM_BIAS,
    tieBias: TMEA_TIE_BIAS,
    centerPull: TMEA_CENTER_PULL,
    intervalWeights: TMEA_INTERVAL_WEIGHTS,
    // Close re-do or ti-do, as nine of the twelve past Area melodies do.
    endByStep: true,
    firstBarBeats: true,
    // The chart's largest interval is the one sung, across a rest too.
    restHoldsLine: true,
    // Every exercise ends on do, as every one in TMEA's examples does (Blaine, 8 October 2026).
    endOnDo: true,
    ...TMEA_SHORT_CAPS,
    // A sung line's beat flow, as the page sends it (line-proportions.ts).
    beatFlow: true,
    // ...and its shape: a question and an answer, nothing brought back (unison-melody.ts).
    phrasing: "audition",
    // Over a chord progression, as the page writes it: the worksheets and the
    // checks used to leave this out, so they measured a writer no one saw.
    progressions: true,
    accidentalsFollowStep: true,
    ...(l.sharpDegrees.length ? { alteredDraw: TMEA_ALTERED_DRAW } : {}),
    dynamics: [],
    partsObject: { numofParts: 1, parts: { Unison: { order: 0, smallName: "U" } } },
  };
}
