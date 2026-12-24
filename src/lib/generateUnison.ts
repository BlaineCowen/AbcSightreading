import { keySignatures as sharedKeySignatures } from "../resources/key-signatures";
import { cleanProportionParams } from "./line-proportions";
import { chords } from "../resources/chords";
import { writeProgressionLine } from "./unison-progressions";
import { echoRhythm, phrasingFrom, planMelody, trueEchoes, type MelodyPlan } from "./unison-melody";
import type { Chord } from "../types/ChordSet";
import { type Rhythm } from "../resources/rhythms";
import { noteArray } from "../resources/noteArray";
import {
  alterationOf,
  fixedDoFor,
  minorSolfegeFrom,
  minorSyllable,
  noteNameFor,
  type LyricSystem,
  type MinorSolfege,
} from "../resources/solfege";
import { generateRandomRhythm } from "./rhythm-generation";
import { beatsFirstBar } from "./first-bar";
import { beatUnitOf, resolveMeter } from "./meter";
import {
  counting,
  customSyllableSystem,
  defaultSyllableSystem,
  isSyllableSystemId,
  resolveSyllable,
  prefsSetFor,
  syllableSystems,
  type PositionContext,
  type SyllableContext,
  type SyllableSystem,
} from "../resources/rhythm-syllables";
import type { Cadence, RhythmWithPattern } from "./types";
import {
  isAllowedMove,
  landablePolicy,
  largestSkip,
  livePitches,
  toSkipPolicy,
  STEP_ONLY,
  type SkipNote,
  type SkipPolicy,
} from "./skip-policy";
import { figureCap, shortCapsFrom, type ShortCaps } from "./short-note-skips";
import {
  canSkipFrom,
  capEighthRuns,
  restsToBreaths,
  shapeFactor,
  skipCount,
  skipReachable,
  skipsWantedFor,
  SKIP_DRAWS,
} from "./unison-phrasing";
import { degreesConnected, NO_LANDING_MESSAGE, NO_NOTES_MESSAGE } from "./skip-settings";
import { SettingsError } from "./settings-error";
import {
  drawDynamics,
  dynamicsSetFrom,
  phraseStarts,
  type DynamicMark,
  type PlacedDynamic,
} from "./dynamics";

// interface AbcObject {
//   key: string;
//   timeSig: string;
//   parts: string;
//   form: string;
//   bpm: number;
//   measures: number;
// }

let baseNoteArray = [
  "C,,",
  "D,,",
  "E,,",
  "F,,",
  "G,,",
  "A,,",
  "B,,",
  "C,",
  "D,",
  "E,",
  "F,",
  "G,",
  "A,",
  "B,",
  "C",
  "D",
  "E",
  "F",
  "G",
  "A",
  "B",
  "c",
  "d",
  "e",
  "f",
  "g",
  "a",
  "b",
  "c'",
  "d'",
  "e'",
  "f'",
  "g'",
  "a'",
  "b'",
  "c''",
];

interface ChordSet {
  [key: string]: {
    name: string;
    triadNotes: number[];
    root: number;
    chordFamily?: string;
    nextChordPossibilities: { name: string; weight: number }[];
    type: string;
    sharpScaleDegree: number | undefined;
    flatScaleDegree: number | undefined;
    baseMultiplier: number;
  };
}

// The shared key table (src/resources/key-signatures.ts): the same
// key-relative degrees this file's own major-only copy held, and the minor
// keys besides, which the Unison page now offers.
const keySignatures = sharedKeySignatures;

interface Note {
  name: string;
  degree: number;
  pitchValue: number;
}

interface GenerateChordParams {
  key: string;
  /** The skip rule (skip-policy.ts). A number from older callers is wrapped in createNewSrOnce. */
  maxSkip: SkipPolicy;
  noteIndex: number;
  partObject: any;
  randPartIndex: number;
  chordTriadCopy: number[];
  baseNoteArray: string[];
  renderedChordProgression: any[];
  bassGenNoteArray: Note[];
  randRhythmObjects: Rhythm[];
  otherPartNotes: any[];
  noteList: Note[];
  chords: Chord[];
  sharpScaleDegrees: Set<number>;
  flatScaleDegrees: Set<number>;
}

interface ChordNoteObject {
  partName: string;
  noteLength: number;
  name: string;
  degree: number;
  pitchValue: number;
  chord: any;
  rhythm: Rhythm | null;
  isPatternStart: boolean;
  isPatternEnd: boolean;
  patternIndex: number | null;
}

/**
 * A rhythm failure, with the ties hint where ties could help. "No rhythms of
 * this kind are selected" is not one: no tie fills a bar from nothing.
 */
function withTiesHint(message: string, tiesOn: boolean): string {
  return tiesOn || /rhythms are selected/.test(message) ? message : `${message} Or turn on "Ties across barline".`;
}

function checkForIllegalVoiceLeading(arr: number[]) {
  // if array length is 1, return true
  if (arr.length === 1) {
    return true;
  }
  var sortedArr = [...arr].sort((a, b) => a - b);
  if (sortedArr.join(",") === arr.join(",")) {
    return true;
  } else {
    return false;
  }
}

function getRandomByWeight(
  arr: { name: any; weight: number }[],
  chords: Chord[]
) {
  if (arr.length === 0) {
    return null; // Handle empty array case
  }

  // change weight to weight * chords[arr[i].name].baseMultiplier
  arr = arr.map((element) => {
    const chord = chords.find((c) => c.name === element.name);
    if (!chord) {
      return element;
    }
    return {
      name: element.name,
      weight: element.weight * chord.baseMultiplier * 100,
    };
  });

  // Shuffle the array (Fisher-Yates shuffle)
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  var totalWeight = arr.reduce((acc, val) => acc + val.weight, 0);
  var randomNum = Math.floor(Math.random() * totalWeight);
  var weightSum = 0;

  for (var i = 0; i < arr.length; i++) {
    weightSum += arr[i].weight;
    if (randomNum < weightSum) {
      // Use < instead of <=
      return arr[i];
    }
  }

  return arr[arr.length - 1]; // Fallback, though normally shouldn't be reached
}

function getRandomRhythmByWeight(arr: Rhythm[]) {
  if (arr.length === 0) {
    return null; // Handle empty array case
  }

  // Shuffle the array (Fisher-Yates shuffle)
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  var totalWeight = arr.reduce((acc, val) => acc + val.weight, 0);
  var randomNum = Math.floor(Math.random() * totalWeight);
  var weightSum = 0;

  for (var i = 0; i < arr.length; i++) {
    weightSum += arr[i].weight;
    if (randomNum < weightSum) {
      // Use < instead of <=
      return arr[i];
    }
  }

  return arr[arr.length - 1]; // Fallback, though normally shouldn't be reached
}

export function generateRandomRhythmCombination(
  rhythmArray: Rhythm[],
  targetSum: number,
  tsPerMeasure: number
): { numbers: number[]; rhythmObjects: Rhythm[] } {
  // console.log("=== RHYTHM COMBINATION GENERATION START ===");
  // console.log("🔍 Rhythm generation params:", {
  //   rhythmArrayLength: rhythmArray?.length || 0,
  //   targetSum,
  //   tsPerMeasure,
  // });

  if (!rhythmArray || rhythmArray.length === 0) {
    throw new Error("No rhythms provided for generation");
  }

  // console.log(
  //   "📝 Available rhythms:",
  //   rhythmArray.map((r) => ({
  //     name: r.name,
  //     totalValue: r.totalValue,
  //     pattern: r.pattern,
  //     abcValue: r.abcValue,
  //   }))
  // );

  let rhythmResult: Rhythm[] = [];
  let currentSum = 0;
  let currentCombination: number[] = [];
  let totalRuns = 0;

  // Sort array by duration (descending)
  rhythmArray.sort((a, b) => b.totalValue - a.totalValue);

  // Weight rhythms based on their duration and how well they fit in measures
  rhythmArray = rhythmArray.map((r) => ({
    ...r,
    weight: r.totalValue <= tsPerMeasure ? r.totalValue : 1,
  }));

  // console.log(
  //   "📝 Sorted and weighted rhythms:",
  //   rhythmArray.map((r) => ({
  //     name: r.name,
  //     totalValue: r.totalValue,
  //     weight: r.weight,
  //   }))
  // );

  while (currentSum !== targetSum && totalRuns < 1000) {
    // console.log(
    //   `🔄 Rhythm generation attempt ${
    //     totalRuns + 1
    //   }/1000, currentSum: ${currentSum}, targetSum: ${targetSum}`
    // );
    let measureArray: number[] = [];
    let measureRhythmArr: Rhythm[] = [];
    let measureRhythm = 0;
    let measureRuns = 0;
    const maxMeasureRuns = 20; // Increased from 10 to allow more attempts

    // Fill current measure
    while (measureRhythm < tsPerMeasure && measureRuns < maxMeasureRuns) {
      const remainingInMeasure = tsPerMeasure - measureRhythm;
      const remainingTotal = targetSum - currentSum - measureRhythm;

      // console.log(
      //   `📝 Measure fill attempt ${
      //     measureRuns + 1
      //   }, remainingInMeasure: ${remainingInMeasure}, remainingTotal: ${remainingTotal}`
      // );

      // Filter rhythms that can fit in both the measure and total remaining space
      let filteredRhythms = rhythmArray.filter((r) => {
        const rhythmValue = r.totalValue;
        return (
          rhythmValue <= remainingInMeasure &&
          rhythmValue <= remainingTotal &&
          (remainingInMeasure % rhythmValue === 0 ||
            remainingInMeasure - rhythmValue >= 8)
        ); // Ensure we don't leave awkward small gaps
      });

      // console.log(
      //   `📝 Filtered rhythms for this measure:`,
      //   filteredRhythms.map((r) => ({
      //     name: r.name,
      //     totalValue: r.totalValue,
      //   }))
      // );

      // If no rhythms fit, try to find exact matches for remaining space
      if (filteredRhythms.length === 0) {
        // console.log("⚠️ No rhythms fit, trying exact matches");
        filteredRhythms = rhythmArray.filter(
          (r) => r.totalValue === remainingInMeasure
        );
      }

      // If still no matches, try the smallest available rhythm
      if (filteredRhythms.length === 0) {
        // console.log("⚠️ Still no matches, trying smallest rhythm");
        const smallestRhythm = rhythmArray
          .filter((r) => r.totalValue <= remainingInMeasure)
          .sort((a, b) => a.totalValue - b.totalValue)[0];
        if (smallestRhythm) {
          filteredRhythms = [smallestRhythm];
        }
      }

      if (filteredRhythms.length > 0) {
        const selectedRhythm = getRandomRhythmByWeight(filteredRhythms);
        if (selectedRhythm) {
          // console.log(
          //   `✅ Selected rhythm: ${selectedRhythm.name} (value: ${selectedRhythm.totalValue})`
          // );
          if (selectedRhythm.pattern) {
            for (let i = 0; i < selectedRhythm.abcValue.length; i++) {
              const noteAbcValue = selectedRhythm.abcValue[i];
              const isNoteRest = noteAbcValue.startsWith("z");
              const value = parseInt(noteAbcValue.replace(/^[a-z]+/i, ""));
              measureArray.push(value);
              measureRhythmArr.push({
                ...selectedRhythm,
                abcValue: [noteAbcValue],
                totalValue: value,
                singleNoteValue: value,
                isPatternNote: true,
                isPatternStart: i === 0,
                isPatternEnd: i === selectedRhythm.abcValue.length - 1,
                patternIndex: i,
                rest: isNoteRest,
              });
            }
          } else {
            measureArray.push(selectedRhythm.totalValue);
            measureRhythmArr.push({
              ...selectedRhythm,
              singleNoteValue: selectedRhythm.totalValue,
              isPatternNote: false,
              isPatternStart: false,
              isPatternEnd: false,
              patternIndex: null,
            });
          }
          measureRhythm = measureArray.reduce((a, b) => a + b, 0);
        }
      }
      measureRuns++;
    }

    // Only add the measure if it's complete or we're at the end
    const measureSum = measureArray.reduce((a, b) => a + b, 0);
    if (measureSum === tsPerMeasure || currentSum + measureSum === targetSum) {
      currentCombination = currentCombination.concat(measureArray);
      currentSum += measureSum;
      rhythmResult = rhythmResult.concat(measureRhythmArr);
      // console.log(`✅ Added measure, new currentSum: ${currentSum}`);
    }

    totalRuns++;
  }

  if (totalRuns >= 1000 || currentSum !== targetSum) {
    return { numbers: [], rhythmObjects: [] };
  }

  // console.log("✅ Rhythm combination generated successfully");
  // console.log("📊 Final result:", {
  //   numbers: currentCombination,
  //   rhythmObjects: rhythmResult.length,
  //   totalValue: currentCombination.reduce((a, b) => a + b, 0),
  // });
  // console.log("=== RHYTHM COMBINATION GENERATION COMPLETE ===");

  return { numbers: currentCombination, rhythmObjects: rhythmResult };
}

/**
 * Is note `index` sung on the pitch before it? Yes when it is a short note
 * inside a figure (short-note-skips.ts) and its cap is 0 - ti-ti on one
 * pitch, what "Move 8th Notes" off always did. Draws no random number.
 */
function shouldTieEighthNotes(
  index: number,
  caps: ShortCaps,
  rhythms: RhythmWithPattern[]
): boolean {
  return figureCap(index, rhythms as any, caps) === 0;
}

/**
 * The message when 100 walks all failed. Max skip is not in force with exact
 * skips on (the control is dimmed), so that hint names a skip instead.
 */
export function generationFailedMessage(policy: SkipPolicy): string {
  return policy.kind === "max"
    ? "Could not generate a melody with the selected options. Please adjust the settings, such as increasing the Max Skip or adding more scale degrees."
    : "Could not generate a melody with the selected options. Please adjust the settings, such as adding a skip or more scale degrees.";
}

function generateChordProgression(
  timeSig: any,
  numOfMeasures: any,
  bassRangeNoteList: Note[],
  policy: SkipPolicy,
  randNoteLengths: number[],
  chords: Chord[],
  scaleDegrees: number[],
  /** Max 8th / 16th skip: the moves between the short notes inside a figure. */
  shortCaps: ShortCaps,
  randRhythmObjects: RhythmWithPattern[],
  accidentalsFollowStep: boolean,
  /**
   * The chromatic degrees selected, 0-based like `scaleDegrees`. A chord that
   * carries one of these makes that degree a legal note - altered - even when
   * its natural form is not selected. See `usable`.
   */
  chromatic: { sharps: Set<number>; flats: Set<number>; max?: number } = {
    sharps: new Set(),
    flats: new Set(),
  },
  /**
   * A rest holds the line in Max skip mode too, so the largest skip is
   * measured between sung notes: TMEA's "intervals no greater than a 4th"
   * are the intervals sung (tmea-presets.ts). Exact skips always do.
   */
  restHoldsLine = false,
  /**
   * End on do (when it is selected), heading there as it would for any home
   * note: a NYSSMA level's line ends on do, as the sight-reading examples do.
   * Otherwise do, mi or so, whichever are selected (isHome).
   */
  endOnDo = false,
  /**
   * How hard the line keeps to the middle of its range: 0 spreads it over the
   * whole range (the default, RANGE_SPREAD below); above 0 a pitch's weight
   * falls off as exp(-centerPull * (distance from the middle / half the
   * range)^2), so the outer notes come up now and then and the line sits in
   * the middle. TMEA (tmea-presets.ts TMEA_CENTER_PULL; Blaine, 4 December
   * 2026: the lines sat at the top of the range too often).
   */
  centerPull = 0,
  /**
   * How likely each size of move is, by diatonic steps (index 0 a repeat, 1 a
   * step, 2 a third...; the last entry covers anything larger), multiplied
   * into both the note picked and the chord that offers it. Null leaves
   * moves as the chords give them. TMEA (tmea-presets.ts TMEA_INTERVAL_WEIGHTS):
   * the past Area melodies move by step about half the time and never leap
   * past a sixth, where chord tones alone leapt a sixth or more 7 times an
   * exercise.
   */
  intervalWeights: number[] | null = null,
  /**
   * The note before the last is a step from the closing do (re or ti) when
   * the chords and range allow one: nine of the twelve past TMEA Area
   * melodies close re-do or ti-do; drawn freely, under half of ours did.
   */
  endByStep = false
) {
  /**
   * Is this the altered note the chord carries, and one the reader asked for?
   * Then generateChord will write it with its accidental.
   */
  const isChromaticIn = (chord: Chord | undefined, note: Note) =>
    !!chord &&
    ((chord.sharpScaleDegree === note.degree && chromatic.sharps.has(note.degree)) ||
      (chord.flatScaleDegree === note.degree && chromatic.flats.has(note.degree)));

  /**
   * An altered note may only be written where the note it resolves to is in
   * the range. Otherwise the line has nowhere to go: fi in G is C sharp, and
   * with a range topping out at C its resolution D does not exist, so every
   * walk that landed on it died - 20 generations in 20 failed outright, where
   * before they had simply left the fi out.
   */
  const canResolve = (chord: Chord | undefined, note: Note) => {
    const up = chord?.sharpScaleDegree === note.degree;
    const target = note.pitchValue + (up ? 1 : -1);
    return bassRangeNoteList.some((n) => n.pitchValue === target);
  };

  /**
   * About one altered note in eight is a drill; more is a different key. V/V
   * leads to V and V back to V/V so readily that, uncapped, fi alone came to
   * 11 notes in 32. At the cap an altered note stops being usable at all -
   * which also steers the chord choice, since a chord whose only singable note
   * is the altered one (V/V over 1, 3 and 5) is then unreachable.
   */
  const chromaticCap = () =>
    chromatic.max !== undefined ? chromatic.max : Math.max(2, Math.round(randNoteLengths.length / 8));
  const chromaticSoFar = () =>
    chordProgression.filter((c, k) => isChromaticIn(c?.chord, bassNoteArray[k])).length;
  /**
   * ...and shared between the degrees selected. One cap for all of them let
   * the easiest to reach take every slot: with sharp 4 and flat 7 in G, fi
   * came out four times an exercise and te never.
   */
  const selectedCount = Math.max(1, chromatic.sharps.size + chromatic.flats.size);
  const perDegreeCap = () => Math.max(1, Math.ceil(chromaticCap() / selectedCount));
  const soFarOf = (degree: number) =>
    chordProgression.filter(
      (c, k) => bassNoteArray[k]?.degree === degree && isChromaticIn(c?.chord, bassNoteArray[k])
    ).length;

  /**
   * Can this note be sung over this chord?
   *
   * A chord tone, and either a natural degree that was selected or the altered
   * note the chord carries. The natural-only rule was why selecting a sharp 4
   * did nothing without the natural 4 as well: fi is degree 3 in V/V, and a
   * line built only from selected naturals could never reach degree 3 at all.
   */
  const usable = (chord: Chord | undefined, note: Note) =>
    !!chord &&
    chord.triadNotes.includes(note.degree) &&
    (scaleDegrees.includes(note.degree) ||
      (isChromaticIn(chord, note) &&
        chromaticSoFar() < chromaticCap() &&
        soFarOf(note.degree) < perDegreeCap() &&
        canResolve(chord, note)));

  /**
   * When the chord offers the altered note the reader is drilling, sing it
   * most of the time. Picking uniformly among three chord tones left it to a
   * one-in-three chance even on the chord built to produce it.
   */
  const CHROMATIC_PREFERENCE = 0.75;
  const pickBass = (candidates: Note[], chord: Chord | undefined) => {
    const altered = candidates.filter((n) => isChromaticIn(chord, n));
    const plain = candidates.filter((n) => !isChromaticIn(chord, n));
    const pool =
      altered.length === 0
        ? candidates
        : chromaticSoFar() >= chromaticCap()
          ? plain.length > 0 ? plain : candidates
          : Math.random() < CHROMATIC_PREFERENCE ? altered : candidates;
    // Staying on the last pitch was one choice among the chord tones in reach,
    // so it came up about as often as moving - and on top of the eighth pairs
    // that repeat by design, half of every line was repeated notes: 64-68% on a
    // do-re-mi exercise, which is meant to teach the steps. Moving is preferred
    // now; a repeat still comes when it is all the chord offers, or by chance.
    const moving = pool.filter((n) => n.pitchValue !== prevBassNote?.pitchValue);
    const from =
      moving.length > 0 && (justRepeated() || Math.random() < MOVE_PREFERENCE) ? moving : pool;
    // Favour the pitches the line has sung least, so it travels the range it
    // was given. Chosen evenly, the line sat where the tonic and dominant
    // chords keep it - do and so a sixth of the notes each, la and ti half
    // that, the outer notes of a wide range 4% - and a reader practised the
    // middle of their voice only.
    // By degree as well as by pitch: counted by pitch alone, a range with
    // two dos in it offered do twice as often as la, and a 1 2 3 5 6 line
    // was a third do and a tenth la.
    // Exact skips only: reach for the listed skips, and away from see-sawing
    // (unison-phrasing.ts). Max skip mode draws exactly what it always did.
    const weights = from.map(
      (n) =>
        ((shaping ? shapeOf(n, chord, bassNoteArray.length) : 1) * centered(n) * moveWeight(n, prevBassNote)) /
        (Math.pow(1 + uses(n), centerPull > 0 ? 1 : RANGE_SPREAD) * Math.pow(1 + degreeUses(n), DEGREE_SPREAD))
    );
    let r = Math.random() * weights.reduce((a, w) => a + w, 0);
    for (let k = 0; k < from.length; k++) {
      r -= weights[k];
      if (r <= 0) return from[k];
    }
    return from[from.length - 1];
  };
  const MOVE_PREFERENCE = 0.8;
  /**
   * Whether the last two notes were one pitch - a ti-ti on one note, most
   * often, with Move eighths off. The next note then moves whenever anything
   * lets it: a third note on the same pitch came once or twice an exercise.
   */
  const justRepeated = () => {
    const n = bassNoteArray.length;
    if (n >= 2 && bassNoteArray[n - 1].pitchValue === bassNoteArray[n - 2].pitchValue) return true;
    // Likewise a note that opens a ti-ti sung on one pitch: it is about to be
    // sung twice, so it should not repeat the note before it as well.
    return shouldTieEighthNotes(n + 1, shortCaps, randRhythmObjects as RhythmWithPattern[]);
  };
  /**
   * How hard the line reaches for pitches it has sung least: a candidate's
   * weight is 1 / (1 + times sung)^RANGE_SPREAD, and CHORD_SPREAD is how often
   * the chord is chosen to offer one. Measured over 8-bar lines (200 each):
   * a wide range (A3-E5) reached both ends 30% of the time before, 80% now;
   * with skips of a third, 44% -> 94%; an octave, 88% -> 100%. Ending on do
   * held (87-100%), repeats did not rise, and nothing failed.
   */
  const RANGE_SPREAD = 2;
  /** The middle of the range, and half its span, for `centerPull`. */
  const rangePitches = bassRangeNoteList.map((n) => n.pitchValue);
  const rangeMid = (Math.min(...rangePitches) + Math.max(...rangePitches)) / 2;
  const rangeHalf = Math.max(1, (Math.max(...rangePitches) - Math.min(...rangePitches)) / 2);
  /** `intervalWeights` for the move from `from` to `n`. */
  const moveWeight = (n: Note, from: Note | undefined) =>
    intervalWeights && from
      ? intervalWeights[Math.min(Math.abs(n.pitchValue - from.pitchValue), intervalWeights.length - 1)]
      : 1;
  const centered = (n: Note) => (centerPull > 0 ? Math.exp(-centerPull * Math.pow((n.pitchValue - rangeMid) / rangeHalf, 2)) : 1);
  const DEGREE_SPREAD = 1;
  const CHORD_SPREAD = 0.5;
  const uses = (n: Note) => bassNoteArray.filter((b) => b.pitchValue === n.pitchValue).length;
  const degreeUses = (n: Note) => bassNoteArray.filter((b) => b.degree === n.degree).length;
  /** Least sung first: a pitch's own count, then its degree's as the tiebreak. */
  const sungScore = (n: Note) => uses(n) * 1000 + degreeUses(n);
  /**
   * A line starts and ends on a note of the tonic triad - do, mi or so,
   * whichever of them are selected. It used to be made to end on do, and it
   * steered toward do over its last notes to get there, which with 1 2 3 5 6
   * left so and la a tenth of the line each.
   */
  const isHome = (note: Note) => [0, 2, 4].includes(note.degree) && scaleDegrees.includes(note.degree);
  /** Where the line ends: home, or do alone with `endOnDo`. */
  const isEnd = endOnDo && scaleDegrees.includes(0) ? (note: Note) => note.degree === 0 : isHome;
  /**
   * How many notes early a line starts heading home: the notes it needs to
   * walk there, plus this. Measured on "up to so" (by step, do to so) when
   * home was do alone: 2 ended there 62% of the time, 4 at 80%, 6 at 89%.
   */
  const HOME_MARGIN = 6;
  /**
   * The same, with exact skips. Six notes early, a line at ti one step under
   * high do was held to notes nearer home for its last bar and more - only
   * do' - and sang do' ti do' ti on the way out (Level IV: a quarter of its
   * A-B-A-Bs). Three keeps it free longer; the n-2 note still has to lead
   * home. Measured over the NYSSMA levels: no failures, top-2 pitches' share
   * and phrases stuck inside a 3rd both down (scripts/measure-nyssma-music.ts).
   */
  const SHAPED_HOME_MARGIN = 3;
  /** Whether a closing note in range is one step from this one (re or ti to do), for `endByStep`. */
  const stepsHome = (note: Note) =>
    bassRangeNoteList.some((n) => isEnd(n) && Math.abs(n.pitchValue - note.pitchValue) === 1);
  /** How far a note is from the nearest home note in range, in scale steps. */
  const distanceHome = (note: Note) =>
    Math.min(
      Infinity,
      ...bassRangeNoteList.filter(isEnd).map((n) => Math.abs(n.pitchValue - note.pitchValue))
    );
  /** Whether a home note other than this one is within a skip of it. */
  const leadsHome = (note: Note, chord: Chord | undefined) =>
    bassRangeNoteList.some(
      (n) =>
        isEnd(n) &&
        n.pitchValue !== note.pitchValue &&
        isAllowedMove(
          sungNote(note, chord),
          sungNote(n, undefined),
          randNoteLengths[randNoteLengths.length - 1],
          policy
        )
    );

  // console.log("=== CHORD PROGRESSION GENERATION START ===");
  // console.log("🔍 Initial bassRangeNoteList:", bassRangeNoteList);
  // console.log("🔍 Scale degrees:", scaleDegrees);
  // console.log("🔍 Other params:", {
  //   timeSig,
  //   numOfMeasures,
  //   maxSkip,
  //   randNoteLengthsLength: randNoteLengths.length,
  //   chordsLength: chords.length,
  // });

  let bassNoteArray: Note[] = [];
  /** The rule for the move into the note being chosen: the policy, or a step after an altered note. */
  let activePolicy: SkipPolicy = policy;


  // const tonicNotes = bassRangeNoteList.filter((note) => note.degree === 0);
  // bassNoteArray.push(tonicNotes[Math.floor(Math.random() * tonicNotes.length)]);

  // make sure that in chords[objects].nextChordPossibilities, the chord name is in the chords object
  // console.log("🔍 Filtering chord nextChordPossibilities...");
  for (const chord in chords) {
    if (chords[chord].nextChordPossibilities) {
      const originalLength = chords[chord].nextChordPossibilities.length;
      chords[chord].nextChordPossibilities = chords[
        chord
      ].nextChordPossibilities.filter((chord: { name: string }) =>
        chords.find((c) => c.name === chord.name)
      );
      const filteredLength = chords[chord].nextChordPossibilities.length;
      if (originalLength !== filteredLength) {
        // console.log(
        //   `📝 Filtered chord ${chords[chord].name}: ${originalLength} -> ${filteredLength} possibilities`
        // );
      }
    }
  }

  var chordGenFails = 0;

  var numOfChords = randNoteLengths.length;
  // console.log("📊 Number of chords to generate:", numOfChords);

  // console.log(
  //   "🔍 Before filtering bassRangeNoteList:",
  //   bassRangeNoteList.map((n) => ({ degree: n.degree, name: n.name }))
  // );
  // console.log("🔍 Filtering for scale degrees:", scaleDegrees);

  const originalBassRangeLength = bassRangeNoteList.length;
  bassRangeNoteList = bassRangeNoteList.filter((note) => {
    const included =
      scaleDegrees.includes(note.degree) ||
      chromatic.sharps.has(note.degree) ||
      chromatic.flats.has(note.degree);
    // if (!included) {
    //   console.log(
    //     `❌ Note ${note.name} (degree ${note.degree}) excluded - not in scale degrees`
    //   );
    // }
    return included;
  });

  // console.log(
  //   "🔍 After filtering bassRangeNoteList:",
  //   bassRangeNoteList.map((n) => ({ degree: n.degree, name: n.name }))
  // );
  // console.log(
  //   `📊 Filtered ${originalBassRangeLength} -> ${bassRangeNoteList.length} notes`
  // );

  if (bassRangeNoteList.length === 0) {
    throw new SettingsError(
      "No valid notes found in range for the selected scale degrees"
    );
  }

  // Exact skips: leave out any pitch the line could start on or move to but
  // never leave, or never get home from - low sol, say, when the only skip
  // from sol is down to a do below the range and no neighbour is selected.
  // The line used to sit on it for the whole exercise. A note whose degree is
  // only selected altered is sung altered, so left by step. (Max skip mode
  // keeps every pitch: livePitches returns them all.) With no home note in
  // range at all, the tonic check below says so instead.
  if (policy.kind === "custom" && bassRangeNoteList.some(isHome)) {
    const live = new Set(
      livePitches(
        bassRangeNoteList.map((n) => ({ ...n, chromatic: !scaleDegrees.includes(n.degree) })),
        policy,
        isHome
      ).map((n) => n.pitchValue)
    );
    if (live.size === 0) {
      throw new SettingsError(
        "With these skips the line would get stuck on a note it cannot leave in this range. Add a skip, select the notes in between, or widen the range."
      );
    }
    bassRangeNoteList = bassRangeNoteList.filter((n) => live.has(n.pitchValue));
  }

  // pick a random note from bassRangeNoteList degree 0,2,4
  let tonicNotes = bassRangeNoteList.filter((note) =>
    [0, 2, 4].includes(note.degree) && scaleDegrees.includes(note.degree)
  );

  // console.log(
  //   "🔍 Tonic notes found:",
  //   tonicNotes.map((n) => ({ degree: n.degree, name: n.name }))
  // );

  if (tonicNotes.length === 0) {
    throw new SettingsError(
      "No tonic notes found in the selected range and scale degrees. Please adjust the settings."
    );
  }

  // Degree first, then which octave: drawn by pitch, a range holding two dos
  // started on do half the time.
  const pickStart = () => {
    const degrees = [...new Set(tonicNotes.map((n) => n.degree))];
    const degree = degrees[Math.floor(Math.random() * degrees.length)];
    const at = tonicNotes.filter((n) => n.degree === degree);
    return at[Math.floor(Math.random() * at.length)];
  };
  bassNoteArray.push(pickStart());

  let prevBassNote = bassNoteArray[0];
  let prevChord = {
    chord: chords[0],
    length: 8,
    triadDegrees: chords[0].triadNotes,
  };

  let bassDegrees = bassRangeNoteList.filter(
    (note) =>
      isAllowedMove(prevBassNote, note, randNoteLengths[1] ?? 0, policy, randNoteLengths[0]) &&
      scaleDegrees.includes(note.degree)
  );

  var chordProgression: any[] = [];
  /** A note as the skip rule sees it: altered when this chord makes it so. */
  const sungNote = (note: Note, chord: Chord | undefined): SkipNote => ({
    pitchValue: note.pitchValue,
    degree: note.degree,
    chromatic: isChromaticIn(chord, note),
  });
  /**
   * Exact skips mode shapes the line (unison-phrasing.ts): a listed skip is
   * reached for - hard until the line has sung one - and going straight back
   * to the note two before (A-B-A) is avoided. Max skip mode never looks.
   */
  const shaping = policy.kind === "custom";
  const skipsWanted = skipsWantedFor(Number(numOfMeasures) || 8);
  const isRestAt = (k: number) => (randRhythmObjects[k] as any)?.rest === true;
  /** The pitches sung so far: a rest holds the line but is not sung. */
  const sungSoFar = () => bassNoteArray.filter((_, k) => !isRestAt(k)).map((n) => n.pitchValue);
  /** The natural notes a skip may land on. */
  const skipTargets = () =>
    bassRangeNoteList.filter((n) => scaleDegrees.includes(n.degree)).map((n) => sungNote(n, undefined));
  /** Could a listed skip leave `note` (at index i) for the next note sung? */
  const startsSkip = (note: Note, chord: Chord | undefined, i: number) => {
    let j = i + 1;
    while (j < numOfChords && isRestAt(j)) j++;
    if (j >= numOfChords) return false;
    return canSkipFrom(
      sungNote(note, chord),
      skipTargets(),
      randNoteLengths[j],
      figureCap(j, randRhythmObjects as any, shortCaps),
      policy
    );
  };
  /** How far a pitch is from the nearest one a listed skip can start from (any length). */
  let startPitches: number[] | null = null;
  const startDistance = (pitch: number) => {
    if (!startPitches) {
      const targets = skipTargets();
      startPitches = targets.filter((a) => canSkipFrom(a, targets, 0, Infinity, anyLength)).map((a) => a.pitchValue);
    }
    return startPitches.length ? Math.min(...startPitches.map((p) => Math.abs(p - pitch))) : 0;
  };
  const anyLength: SkipPolicy = policy.kind === "custom" ? { kind: "custom", moves: policy.moves } : policy;
  const shapeOf = (note: Note, chord: Chord | undefined, i: number) => {
    const sung = sungSoFar();
    const last = sung[sung.length - 1];
    const toward = last !== undefined && startDistance(note.pitchValue) < startDistance(last);
    return shapeFactor(sung, note.pitchValue, startsSkip(note, chord, i), skipsWanted, toward);
  };
  /**
   * The chord decides which notes are on offer, so the shape has to reach the
   * chord choice too: each chord is weighted by the best-shaped note it offers.
   */
  const shapeChords = (possibilities: { name: string; weight: number }[], i: number) => {
    if (!shaping && !intervalWeights) return possibilities;
    return possibilities.map((p) => {
      const info = chords.find((c) => c.name === p.name);
      const offered = bassDegrees.filter((note) => usable(info, note) && reaches(note, info, i));
      if (offered.length === 0) return p;
      // With interval weights, a chord is as likely as the best move it offers.
      return {
        ...p,
        weight:
          p.weight *
          Math.max(...offered.map((n) => (shaping ? shapeOf(n, info, i) : 1) * moveWeight(n, bassNoteArray[i - 1]))),
      };
    });
  };
  /**
   * May the line move from note i-1 to `note`, sung over `chord` (undefined
   * while no chord is chosen yet), under the rule in force for this note?
   * In Max skip mode this is exactly the old check of the distance against
   * the max skip (1 after an altered note). Inside a figure, Max 8th / 16th
   * skip must allow it too.
   */
  const reaches = (note: Note, chord: Chord | undefined, i: number) =>
    Math.abs(note.pitchValue - bassNoteArray[i - 1].pitchValue) <=
      figureCap(i, randRhythmObjects as any, shortCaps) &&
    isAllowedMove(
      sungNote(bassNoteArray[i - 1], chordProgression[i - 1]?.chord),
      sungNote(note, chord),
      randNoteLengths[i],
      activePolicy,
      prevSungLength(i)
    );
  /**
   * The length of the last sung note before slot `i`: a skip is between sung
   * notes (a rest holds the line), and Skips between holds both of them to
   * its note values.
   */
  const prevSungLength = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (!(randRhythmObjects[j] as any)?.rest) return randNoteLengths[j];
    return 0;
  };

  let validProgression = false;

  while (!validProgression && chordGenFails < 100) {
    // console.log(`🔄 Chord progression attempt ${chordGenFails + 1}/100`);
    chordProgression = [];
    bassNoteArray = [pickStart()];

    for (let i = 0; i < numOfChords; i++) {
      // console.log(`📝 Generating chord ${i + 1}/${numOfChords}`);
      activePolicy = policy;

      if (
        shouldTieEighthNotes(
          i,
          shortCaps,
          randRhythmObjects as RhythmWithPattern[]
        )
      ) {
        const prevChord = chordProgression[i - 1];
        chordProgression.push(prevChord);
        bassNoteArray.push(bassNoteArray[i - 1]);
        continue;
      }

      // A rest is not sung. With exact skips on it holds the line where it was, so
      // the next note's skip is measured from the note actually sung before
      // the rest, and a rest cannot hide a skip the list forbids: do, rest,
      // sol is do to sol. (Max skip mode is unchanged: there the snapshot in
      // unison-skip-regression.test.ts holds the walk to what it always did.)
      // It holds the pitch and chord only, never the length: the rest is as long
      // as its own rhythm. Pushing the entry before it as it was wrote a
      // quarter rest after a half as a half, one after an eighth as an eighth
      // rest, and slid every later note off the beat by the difference.
      if ((policy.kind === "custom" || restHoldsLine) && i > 0 && (randRhythmObjects[i] as any)?.rest === true) {
        chordProgression.push({ ...chordProgression[i - 1], length: randNoteLengths[i] });
        bassNoteArray.push(bassNoteArray[i - 1]);
        continue;
      }

      if (i !== 0) {
        // todo add eighth note check
        if (randNoteLengths[i] <= 4) {
          // activePolicy = STEP_ONLY;
        } else {
          activePolicy = policy;
        }
        prevBassNote = bassNoteArray[i - 1];

        prevChord = chordProgression[i - 1];

        // check if prev note was an accidental note
        if (accidentalsFollowStep) {
          if (
            (prevChord.chord.sharpScaleDegree !== undefined &&
              prevChord.chord.sharpScaleDegree === prevBassNote.degree) ||
            (prevChord.chord.flatScaleDegree !== undefined &&
              prevChord.chord.flatScaleDegree === prevBassNote.degree)
          ) {
            activePolicy = STEP_ONLY;
          } else {
            activePolicy = policy;
          }
        }

        // todo add eighth note check
        bassDegrees = bassRangeNoteList.filter((note) => reaches(note, undefined, i));
        // A step is not enough: an altered note resolves in the direction it
        // was altered - fi up to so, te down to la. The step rule alone let 91
        // of 1,103 go the other way (fi down to mi), which is the one thing a
        // reader learning chromatic notes must not be taught.
        if (accidentalsFollowStep && isChromaticIn(prevChord?.chord, prevBassNote)) {
          const up = prevChord.chord.sharpScaleDegree === prevBassNote.degree;
          const resolution = prevBassNote.pitchValue + (up ? 1 : -1);
          bassDegrees = bassDegrees.filter((note) => note.pitchValue === resolution);
        }
        if (bassDegrees.length === 0) {
          // console.log(`❌ No valid bass degrees found for chord ${i}`);
          chordGenFails++;
          bassNoteArray.pop();
          // console.log("chordGenFails ", chordGenFails);
          break;
        }
      }
      if (i === 0) {
        const firstChord = {
          chord: chords[0],
          length: randNoteLengths[i],
          triadDegrees: chords[0].triadNotes,
        };

        chordProgression.push(firstChord);
      } else if (i === numOfChords - 3) {
        // The third-to-last chord must lead to 5
        prevChord = chordProgression[chordProgression.length - 1];
        let nextChordPossibilities =
          prevChord.chord.nextChordPossibilities.filter((possibleNext) => {
            const nextChordInfo = chords.find(
              (c) => c.name === possibleNext.name
            );
            if (!nextChordInfo) return false;

            // Is it reachable with the general maxSkip?
            const isGenerallyReachable = bassDegrees.some((bassNote) =>
              usable(nextChordInfo, bassNote) && reaches(bassNote, nextChordInfo, i)
            );
            if (!isGenerallyReachable) return false;

            // If accidentals must be approached by step...
            if (accidentalsFollowStep) {
              const isAltered =
                nextChordInfo.sharpScaleDegree !== undefined ||
                nextChordInfo.flatScaleDegree !== undefined;

              if (isAltered) {
                // ...check if it can be reached by a step (interval <= 2)
                const isStepwiseReachable = bassRangeNoteList.some(
                  (bassNote) =>
                    usable(nextChordInfo, bassNote) &&
                    Math.abs(bassNote.pitchValue - prevBassNote.pitchValue) <= 2
                );
                return isStepwiseReachable;
              }
            }
            return true;
          });

        if (nextChordPossibilities.length === 0) {
          // console.log(
          //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
          // );

          // Restart the loop if no valid progression is found
          chordGenFails++;
          // erase last bass note
          bassNoteArray.pop();

          // console.log("chordGenFails ", chordGenFails);

          break;
        }

        let nextChordInner = getRandomByWeight(shapeChords(nextChordPossibilities, i), chords);
        if (nextChordInner !== null) {
          let nextChordName = nextChordInner.name;
          let nextChord = {
            chord: chords.find((c) => c.name === nextChordName),
            length: randNoteLengths[i],
            triadDegrees: chords.find((c) => c.name === nextChordName)
              ?.triadNotes,
          };
          let bassNoteToAdd = bassDegrees
            .filter((note) => usable(chords.find((c) => c.name === nextChordName), note))
            .filter((note) => reaches(note, chords.find((c) => c.name === nextChordName), i));
          if (bassNoteToAdd.length > 0) {
            bassNoteArray.push(
              pickBass(bassNoteToAdd, nextChord.chord)
            );
            chordProgression.push(nextChord);
          }
        } else {
          // console.log(
          //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
          // );

          chordGenFails++;
          bassNoteArray.pop();
          // console.log("chordGenFails ", chordGenFails);

          break;
        }
      } else if (i === numOfChords - 2) {
        // The second-to-last chord must be dominant
        prevChord = chordProgression[chordProgression.length - 1];

        // prefer dominant
        let nextChordPossibilities =
          prevChord.chord.nextChordPossibilities.filter((possibleNext) => {
            const nextChordInfo = chords.find(
              (c) => c.name === possibleNext.name
            );
            if (!nextChordInfo) return false;

            // Pre-filter for cadence
            const isCadentialChord =
              nextChordInfo.type === "dominant" ||
              nextChordInfo.type === "predominant";
            if (!isCadentialChord) return false;

            // Is it reachable with the general maxSkip?
            const isGenerallyReachable = bassDegrees.some((bassNote) =>
              usable(nextChordInfo, bassNote) && reaches(bassNote, nextChordInfo, i)
            );
            if (!isGenerallyReachable) return false;

            // If accidentals must be approached by step...
            if (accidentalsFollowStep) {
              const isAltered =
                nextChordInfo.sharpScaleDegree !== undefined ||
                nextChordInfo.flatScaleDegree !== undefined;

              if (isAltered) {
                // ...check if it can be reached by a step (interval <= 2)
                const isStepwiseReachable = bassRangeNoteList.some(
                  (bassNote) =>
                    usable(nextChordInfo, bassNote) &&
                    Math.abs(bassNote.pitchValue - prevBassNote.pitchValue) <= 2
                );
                return isStepwiseReachable;
              }
            }
            return true;
          });
        if (nextChordPossibilities.length === 0) {
          // if no dominant chords are found, try tonic chords
          nextChordPossibilities =
            prevChord.chord.nextChordPossibilities.filter((possibleNext) => {
              const nextChordInfo = chords.find(
                (c) => c.name === possibleNext.name
              );
              if (!nextChordInfo) return false;

              // Pre-filter for cadence
              const isCadentialChord =
                nextChordInfo.type === "dominant-inversion" ||
                nextChordInfo.type === "tonic";
              if (!isCadentialChord) return false;

              // Is it reachable with the general maxSkip?
              const isGenerallyReachable = bassDegrees.some((bassNote) =>
                usable(nextChordInfo, bassNote) && reaches(bassNote, nextChordInfo, i)
              );
              if (!isGenerallyReachable) return false;

              // If accidentals must be approached by step...
              if (accidentalsFollowStep) {
                const isAltered =
                  nextChordInfo.sharpScaleDegree !== undefined ||
                  nextChordInfo.flatScaleDegree !== undefined;

                if (isAltered) {
                  // ...check if it can be reached by a step (interval <= 2)
                  const isStepwiseReachable = bassRangeNoteList.some(
                    (bassNote) =>
                      usable(nextChordInfo, bassNote) &&
                      Math.abs(bassNote.pitchValue - prevBassNote.pitchValue) <=
                        2
                  );
                  return isStepwiseReachable;
                }
              }
              return true;
            });
        }

        // if still no valid progression is found restart the loop
        if (nextChordPossibilities.length === 0) {
          // Restart the loop if no valid progression is found
          // console.log(
          //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
          // );

          chordGenFails++;
          bassNoteArray.pop();
          // console.log("chordGenFails ", chordGenFails);
          break;
        }

        // endByStep: a chord that offers re or ti, a step from the closing do.
        if (endByStep) {
          const stepping = nextChordPossibilities.filter((possibleNext) => {
            const info = chords.find((c) => c.name === possibleNext.name);
            return bassDegrees.some((note) => usable(info, note) && stepsHome(note) && reaches(note, info, i));
          });
          if (stepping.length > 0) nextChordPossibilities = stepping;
        }
        let nextChordInner = getRandomByWeight(shapeChords(nextChordPossibilities, i), chords);
        if (nextChordInner !== null) {
          let nextChordName = nextChordInner.name;
          let nextChord = {
            chord: chords.find((c) => c.name === nextChordName),
            length: randNoteLengths[i],
            triadDegrees: chords.find((c) => c.name === nextChordName)
              ?.triadNotes,
          };
          let bassNoteToAdd = bassDegrees
            .filter((note) => usable(chords.find((c) => c.name === nextChordName), note))
            .filter((note) => reaches(note, chords.find((c) => c.name === nextChordName), i));
          // One from which home is in reach, so the line can end there. Only
          // the first of them was taken, so the same note came every time and
          // with the final often a repeat of it.
          const leading = bassNoteToAdd.filter((n) => leadsHome(n, nextChord.chord));
          if (leading.length > 0) bassNoteToAdd = leading;
          if (endByStep) {
            const stepping = bassNoteToAdd.filter((n) => stepsHome(n) && leadsHome(n, nextChord.chord));
            if (stepping.length > 0) bassNoteToAdd = stepping;
          }
          if (bassNoteToAdd.length > 0) {
            bassNoteArray.push(
              pickBass(bassNoteToAdd, nextChord.chord)
            );
            chordProgression.push(nextChord);
          } else {
            // console.log(
            //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
            // );

            chordGenFails++;
            bassNoteArray.pop();
            // console.log("chordGenFails ", chordGenFails);

            break;
          }
        }
      } else if (i === numOfChords - 1) {
        prevChord = chordProgression[chordProgression.length - 1];

        // The last chord must be "1"
        const nextChord = {
          chord: chords[0],
          length: randNoteLengths[i],
          triadDegrees: chords[0].triadNotes,
        };
        let bassNoteToAdd = bassDegrees
          .filter((note) => usable(chords[0], note))
          .filter((note) => reaches(note, chords[0], i));
        // End on do, mi or so, whichever are selected and in reach (do alone with endOnDo).
        const home = bassNoteToAdd.filter(isEnd);
        // With endOnDo a line that cannot reach do fails here, and is walked again.
        if (home.length > 0 || isEnd !== isHome) bassNoteToAdd = home;
        if (bassNoteToAdd.length > 0) {
          bassNoteArray.push(
            pickBass(bassNoteToAdd, nextChord.chord)
          );
          chordProgression.push(nextChord);
        } else {
          // console.log(
          //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
          // );

          chordGenFails++;
          bassNoteArray.pop();
          // console.log("chordGenFails ", chordGenFails);
          break;
        }
      } else {
        prevChord = chordProgression[chordProgression.length - 1];
        prevBassNote = bassNoteArray[i - 1];
        let nextChordPossibilities =
          prevChord.chord.nextChordPossibilities.filter((possibleNext) => {
            const nextChordInfo = chords.find(
              (c) => c.name === possibleNext.name
            );
            if (!nextChordInfo) return false;

            // Is it reachable with the general maxSkip?
            const isGenerallyReachable = bassDegrees.some((bassNote) =>
              usable(nextChordInfo, bassNote) && reaches(bassNote, nextChordInfo, i)
            );
            if (!isGenerallyReachable) return false;

            // If accidentals must be approached by step...
            if (accidentalsFollowStep) {
              const isAltered =
                nextChordInfo.sharpScaleDegree !== undefined ||
                nextChordInfo.flatScaleDegree !== undefined;

              if (isAltered) {
                // ...check if it can be reached by a step (interval <= 2)
                const isStepwiseReachable = bassRangeNoteList.some(
                  (bassNote) =>
                    usable(nextChordInfo, bassNote) &&
                    Math.abs(bassNote.pitchValue - prevBassNote.pitchValue) <= 2
                );
                return isStepwiseReachable;
              }
            }

            // If not altered (or rule is off), and generally reachable, it's valid.
            return true;
          });

        if (nextChordPossibilities.length === 0) {
          // Restart the loop if no valid progression is found
          // console.log(
          //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
          // );

          chordGenFails++;
          // erase last bass note
          bassNoteArray.pop();

          // console.log("chordGenFails ", chordGenFails);
          break;
        } else {
          // The chord is chosen before the pitch, so preferring motion in
          // pickBass alone could not help where the chord left only a repeat:
          // on do-re-mi, from do, I, IV and vi all offer nothing but do again.
          // Mostly, choose among the chords that let the line move.
          // Heading home: when the notes left are only just enough to walk
          // back to do, go toward it. A stepwise line otherwise wandered up to
          // so and had nowhere to end but so - three "up to so" lines in four.
          const homeDistance = distanceHome(prevBassNote);
          const homing =
            numOfChords - 1 - i <= Math.ceil(homeDistance / Math.max(1, largestSkip(activePolicy))) + (shaping ? SHAPED_HOME_MARGIN : HOME_MARGIN) &&
            homeDistance > 0;
          const towardHome = (note: Note) => distanceHome(note) < homeDistance;
          if (homing) {
            const closer = nextChordPossibilities.filter((possibleNext) => {
              const info = chords.find((c) => c.name === possibleNext.name);
              return bassDegrees.some(
                (note) =>
                  usable(info, note) &&
                  towardHome(note) &&
                  reaches(note, info, i)
              );
            });
            if (closer.length > 0) nextChordPossibilities = closer;
          } else if (Math.random() < CHORD_SPREAD) {
            // The chord decides which pitches are on offer, so the spread has
            // to reach it too: otherwise I and V win the draw and the line is
            // offered do, mi and so again. Mostly, take a chord that offers
            // one of the least-sung pitches in reach.
            const reachable = (info: Chord | undefined) =>
              bassDegrees.filter(
                (note) =>
                  usable(info, note) &&
                  note.pitchValue !== prevBassNote.pitchValue &&
                  reaches(note, info, i)
              );
            const offers = nextChordPossibilities.map((possibleNext) => {
              const notes = reachable(chords.find((c) => c.name === possibleNext.name));
              return { possibleNext, least: notes.length ? Math.min(...notes.map(sungScore)) : Infinity };
            });
            const fewest = Math.min(...offers.map((o) => o.least));
            if (Number.isFinite(fewest)) {
              nextChordPossibilities = offers.filter((o) => o.least === fewest).map((o) => o.possibleNext);
            }
          } else if (Math.random() < MOVE_PREFERENCE) {
            const moving = nextChordPossibilities.filter((possibleNext) => {
              const info = chords.find((c) => c.name === possibleNext.name);
              return bassDegrees.some(
                (note) =>
                  usable(info, note) &&
                  note.pitchValue !== prevBassNote.pitchValue &&
                  reaches(note, info, i)
              );
            });
            if (moving.length > 0) nextChordPossibilities = moving;
          }
          if (justRepeated()) {
            const moving = nextChordPossibilities.filter((possibleNext) => {
              const info = chords.find((c) => c.name === possibleNext.name);
              return bassDegrees.some(
                (note) =>
                  usable(info, note) &&
                  note.pitchValue !== prevBassNote.pitchValue &&
                  reaches(note, info, i) &&
                  (!homing || towardHome(note))
              );
            });
            if (moving.length > 0) nextChordPossibilities = moving;
          }
          let nextChordInner = getRandomByWeight(
            shapeChords(nextChordPossibilities, i),
            chords
          );
          if (nextChordInner === null) {
            chordGenFails++;
            bassNoteArray.pop();
            // console.log("chordGenFails ", chordGenFails);
            break;
          } else {
            let nextChordName = nextChordInner.name;
            let nextChord = {
              chord: chords.find((c) => c.name === nextChordName),
              length: randNoteLengths[i],
              triadDegrees: chords.find((c) => c.name === nextChordName)
                ?.triadNotes,
            };
            let bassNoteToAdd = bassDegrees
              .filter((note) => usable(chords.find((c) => c.name === nextChordName), note))
              .filter((note) => reaches(note, chords.find((c) => c.name === nextChordName), i));
            if (homing) {
              const closer = bassNoteToAdd.filter(towardHome);
              if (closer.length > 0) bassNoteToAdd = closer;
            }
            if (bassNoteToAdd.length > 0) {
              bassNoteArray.push(
                pickBass(bassNoteToAdd, nextChord.chord)
              );
              chordProgression.push(nextChord);
            } else {
              // console.log(
              //   `❌ No valid progression found for pre chord ${prevChord.chord.name} index ${i}`
              // );
              chordGenFails++;
              bassNoteArray.pop();
              // console.log("chordGenFails ", chordGenFails);

              break;
            }
          }
        }
      }
    }

    if (chordProgression.length === numOfChords) {
      validProgression = true;
      // console.log("✅ Valid chord progression found!");
    }
  }

  if (chordGenFails >= 100) {
    throw new Error(generationFailedMessage(policy));
  }
  // console.log(
  //   "✅ Chord progression generated:",
  //   chordProgression.map((chord) => chord.chord.name)
  // );
  // console.log("=== CHORD PROGRESSION GENERATION COMPLETE ===");
  return [chordProgression, bassNoteArray];
}

function createNoteList(tonic: string, numOfNotes: number) {
  const keyLetter = tonic[0].toUpperCase();
  const notes = ["C", "D", "E", "F", "G", "A", "B"];
  const tonicIndex = notes.indexOf(keyLetter);

  if (tonicIndex === -1) {
    return [];
  }

  // Create a mapping from note letter to scale degree based on the tonic
  const degreeMap = new Map<string, number>();
  for (let i = 0; i < 7; i++) {
    const noteName = notes[(tonicIndex + i) % 7];
    degreeMap.set(noteName, i);
  }

  const noteList = [];
  // Use the full noteArray to ensure all possible notes are mapped
  for (
    let currentNoteIndex = 0;
    currentNoteIndex < noteArray.length;
    currentNoteIndex++
  ) {
    const abcNote = noteArray[currentNoteIndex];
    if (!abcNote) continue;

    // Extract the base note letter (e.g., from "C,," or "^F'")
    const noteLetter = abcNote.replace(/[^A-Ga-g]/g, "").toUpperCase();
    const degree = degreeMap.get(noteLetter);

    if (degree !== undefined) {
      noteList.push({
        name: abcNote,
        degree: degree,
        pitchValue: currentNoteIndex,
      });
    }
  }

  return noteList;
}

function findClosestDegrees(
  prevNoteDegree: number,
  otherDegreesInChord: number[]
) {
  const modulo = 8; // Assuming degrees are from 0 to 11 for a chromatic scale. Adjust if needed.

  // Function to calculate modular distance
  const modDist = (a: number, b: number, mod: number) =>
    (((a - b + mod) % mod) + mod) % mod;

  // Find the closest degree above
  let closestDegreeAbove = otherDegreesInChord.reduce((prev, curr) => {
    const prevDist = modDist(prev, prevNoteDegree, modulo);
    const currDist = modDist(curr, prevNoteDegree, modulo);
    return currDist > 0 && currDist < prevDist ? curr : prev;
  });

  // Find the closest degree below
  let closestDegreeBelow = otherDegreesInChord.reduce((prev, curr) => {
    const prevDist = modDist(prevNoteDegree, prev, modulo);
    const currDist = modDist(prevNoteDegree, curr, modulo);
    return currDist > 0 && currDist < prevDist ? curr : prev;
  });

  return { closestDegreeAbove, closestDegreeBelow };
}

// Function to check if a degree is within the cyclical range
function isDegreeWithinRange(
  degree: number,
  closestDegreeBelow: number,
  closestDegreeAbove: number
): boolean {
  if (closestDegreeBelow <= closestDegreeAbove) {
    return degree >= closestDegreeBelow && degree <= closestDegreeAbove;
  } else {
    return degree >= closestDegreeBelow || degree <= closestDegreeAbove;
  }
}

function generateChord(params: GenerateChordParams) {
  // get key
  var key = params.key;
  var maxSkip = params.maxSkip;
  var noteIndex = params.noteIndex;
  var keyObject = keySignatures[key];
  var partObject = params.partObject;
  var randPartIndex = params.randPartIndex;
  var chordTriadCopy = params.chordTriadCopy;
  var baseNoteArray = params.baseNoteArray;
  var currentChord = params.renderedChordProgression[params.noteIndex];
  var bassGenNoteArray = params.bassGenNoteArray;
  var noteList = params.noteList;

  var partName = Object.keys(partObject.parts)[randPartIndex];
  var partOrder = partObject.parts[partName].order;

  var scaleType = "Major";
  var generatedNote = "";

  var chordNoteObject: ChordNoteObject = {
    partName: "",
    noteLength: 0,
    name: "",
    degree: 0,
    pitchValue: 0,
    chord: null,
    rhythm: null,
    isPatternStart: false,
    isPatternEnd: false,
    patternIndex: null,
  };

  var noteLength = currentChord.length;
  var scaleDegreeToAdd: number = 0;
  var singlePartObject =
    partObject.parts[Object.keys(partObject.parts)[randPartIndex]];

  var prevNote: Note = {
    pitchValue: 0,
    name: "",
    degree: 0,
  };

  if (singlePartObject.chordNoteObject.length > 0) {
    prevNote =
      singlePartObject.chordNoteObject[
        singlePartObject.chordNoteObject.length - 1
      ];
  }

  var minRange = noteList.findIndex(
    (note: Note) =>
      note.name === baseNoteArray[singlePartObject.selectedRange[0]]
  );
  if (minRange === -1) {
    minRange = 0;
  }

  var maxRange = noteList.findIndex(
    (note: Note) =>
      note.name === baseNoteArray[singlePartObject.selectedRange[1]]
  );

  var rangeNoteList = noteList.slice(minRange, maxRange);

  if (key.includes("m")) {
    scaleType = "Minor";
  }

  var randomCloseNote: Note = { name: "", degree: 0, pitchValue: 0 };

  if (singlePartObject.order === 0) {
    scaleDegreeToAdd = bassGenNoteArray[noteIndex].degree;
    var rangeNoteListFilter = rangeNoteList.filter(
      (note: Note) => note.degree === scaleDegreeToAdd
    );
    // The line was built pitch by pitch in generateChordProgression, with its
    // skips and its resolutions vetted there. Sing that pitch. Re-deriving it as
    // "the note of this degree closest to the last one" - from a range list
    // found by name, not the one the line was built in - could land an octave
    // away or on the other side of the resolution: fi walked to so and came out
    // on mi, a seventh away.
    const walked = rangeNoteListFilter.find(
      (note: Note) => note.pitchValue === bassGenNoteArray[noteIndex].pitchValue
    );
    if (walked) {
      randomCloseNote = walked;
    } else if (prevNote.pitchValue === 0) {
      randomCloseNote =
        rangeNoteListFilter[
          Math.floor(Math.random() * rangeNoteListFilter.length)
        ];
    } else {
      // pick the closest note to the previous note
      randomCloseNote = rangeNoteListFilter.reduce((prev: Note, curr: Note) =>
        Math.abs(curr.pitchValue - prevNote.pitchValue) <
        Math.abs(prev.pitchValue - prevNote.pitchValue)
          ? curr
          : prev
      );
    }
  } else if (singlePartObject.order !== 0) {
    // check if prev note is undefined
    if (!prevNote) {
      return false;
    }

    if (prevNote.pitchValue === 0) {
      // pitch a random scale degree in chordtriad copy
      var scaleDegreeToAdd: number =
        chordTriadCopy[Math.floor(Math.random() * chordTriadCopy.length)];

      var rangeNoteListFilter = rangeNoteList.filter(
        (note: Note) => note.degree === scaleDegreeToAdd
      );

      randomCloseNote =
        rangeNoteListFilter[
          Math.floor(Math.random() * rangeNoteListFilter.length)
        ];
    }
    if (prevNote.pitchValue !== 0) {
      let otherDegreesInChord: number[] = [];
      let bannedParFifthDegree: number | null = null;

      try {
        Object.keys(partObject.parts).forEach((part: string) => {
          let degreeToCheck =
            partObject.parts[part].chordNoteObject[noteIndex - 1]?.degree;
          if (
            degreeToCheck !== undefined &&
            degreeToCheck !== prevNote.degree
          ) {
            otherDegreesInChord.push(degreeToCheck);
          }
          if (Math.abs(degreeToCheck - prevNote.degree) % 8 === 4) {
            params.otherPartNotes.forEach((note: any) => {
              if (note.partName === part) {
                if (note.degree !== degreeToCheck) {
                  bannedParFifthDegree = (note.degree + 1) % 8;
                }
              }
            });
          }
        });
      } catch (error) {
      }

      let closestDegreeAbove = 0;
      let closestDegreeBelow = 0;

      if (otherDegreesInChord.length !== 0) {
        // let { closestDegreeAbove, closestDegreeBelow } = findClosestDegrees(
        //   prevNoteDegree,
        //   otherDegreesInChord
        // );
      }

      // check if last note is an accidental
      // see if .name includes [^, ^^, =, _, __ ]
      var prevNoteAccidental = prevNote.name.match(/[_^=]/g);

      if (prevNoteAccidental) {
        // maxSkip = 1;
      }

      // The notes as the skip rule sees them. `degree` counts from the key's
      // tonic (createNoteList); a note is altered when it carries an
      // accidental, or will once this chord sharpens or flattens its degree.
      const prevSung: SkipNote = {
        pitchValue: prevNote.pitchValue,
        degree: prevNote.degree,
        chromatic: !!prevNoteAccidental,
      };
      const sung = (note: Note): SkipNote => ({
        pitchValue: note.pitchValue,
        degree: note.degree,
        chromatic:
          (currentChord.chord.sharpScaleDegree === note.degree &&
            params.sharpScaleDegrees.has(note.degree)) ||
          (currentChord.chord.flatScaleDegree === note.degree &&
            params.flatScaleDegrees.has(note.degree)),
      });

      var rangeNoteListFilter = rangeNoteList.filter((note: Note) => {
        const currentChordObj = params.chords.find(
          (c) => c.name === currentChord.chord.name
        );
        return (
          currentChordObj?.triadNotes.includes(note.degree) &&
          (bannedParFifthDegree === null ||
            note.degree !== bannedParFifthDegree) &&
          isAllowedMove(prevSung, sung(note), noteLength, maxSkip)
        );
      });
      if (rangeNoteListFilter.length === 0) {
        // you can repeat degrees
        rangeNoteListFilter = rangeNoteList.filter(
          (note: Note) =>
            params.chords
              .find((c) => c.name === currentChord.chord.name)
              ?.triadNotes.includes(note.degree) &&
            (bannedParFifthDegree === null ||
              note.degree !== bannedParFifthDegree) &&
            isAllowedMove(prevSung, sung(note), noteLength, maxSkip)
        );
      }
      // if still 0 return
      if (rangeNoteListFilter.length === 0) {
        return false;
      }
      if (closestDegreeAbove === closestDegreeAbove) {
        var notesWithinRange = rangeNoteListFilter;
      } else {
        var notesWithinRange = rangeNoteListFilter.filter(
          (note: Note) =>
            isAllowedMove(prevSung, sung(note), noteLength, maxSkip) &&
            isDegreeWithinRange(
              prevNote.degree,
              closestDegreeBelow,
              closestDegreeAbove
            )
        );
      }

      if (notesWithinRange.length === 0) {
        return false;
      }

      randomCloseNote =
        notesWithinRange[Math.floor(Math.random() * notesWithinRange.length)];

      scaleDegreeToAdd = randomCloseNote.degree;
    }
    chordTriadCopy.splice(chordTriadCopy.indexOf(scaleDegreeToAdd), 1);
  }
  if (randomCloseNote === undefined) {
    return false;
  }

  generatedNote = randomCloseNote.name;

  // find the index of the note in the original notesList
  var pitchValue = randomCloseNote.pitchValue;

  var distance = Math.abs(pitchValue - prevNote.pitchValue);

  // see if it is a sharp or flat scale degree in hte chord
  var accidental = null;
  if (
    currentChord.chord.sharpScaleDegree === scaleDegreeToAdd &&
    params.sharpScaleDegrees.has(scaleDegreeToAdd)
  ) {
    accidental = "^";
    if (keyObject.sharps?.indexOf(scaleDegreeToAdd) !== -1) {
      accidental = "^^";
    } else if (keyObject.flats?.indexOf(scaleDegreeToAdd) !== -1) {
      accidental = "=";
    }
  }

  if (
    currentChord.chord.flatScaleDegree === scaleDegreeToAdd &&
    params.flatScaleDegrees.has(scaleDegreeToAdd)
  ) {
    accidental = "_";
    if (keyObject.sharps?.indexOf(scaleDegreeToAdd) !== -1) {
      accidental = "=";
    } else if (keyObject.flats?.indexOf(scaleDegreeToAdd) !== -1) {
      accidental = "__";
    }
  }
  if (accidental) {
    if (
      distance > 1 ||
      pitchValue >= maxRange - 1 ||
      pitchValue <= minRange + 1
    ) {
      // try again
      // return false;
      generatedNote = accidental + generatedNote;
    } else {
      generatedNote = accidental + generatedNote;
    }
  }

  chordNoteObject = {
    partName: partName,
    noteLength: noteLength,
    name: generatedNote,
    degree: scaleDegreeToAdd,
    pitchValue: pitchValue,
    chord: currentChord.chord,
    rhythm: params.randRhythmObjects[params.noteIndex],
    isPatternStart: Boolean(
      params.randRhythmObjects[params.noteIndex]?.pattern &&
        params.randRhythmObjects[params.noteIndex]?.isPatternStart
    ),
    isPatternEnd: Boolean(
      params.randRhythmObjects[params.noteIndex]?.pattern &&
        params.randRhythmObjects[params.noteIndex]?.isPatternEnd
    ),
    patternIndex:
      params.randRhythmObjects[params.noteIndex]?.patternIndex ?? null,
  };

  // Debug log for pattern properties
  // console.log(`Note ${params.noteIndex}:`, {
  //   noteLength,
  //   pattern: params.randRhythmObjects[params.noteIndex]?.pattern,
  //   abcValue: params.randRhythmObjects[params.noteIndex]?.abcValue,
  //   patternIndex: params.randRhythmObjects[params.noteIndex]?.patternIndex,
  //   isPatternStart: params.randRhythmObjects[params.noteIndex]?.isPatternStart,
  //   isPatternEnd: params.randRhythmObjects[params.noteIndex]?.isPatternEnd,
  //   name: params.randRhythmObjects[params.noteIndex]?.name,
  // });

  return chordNoteObject;
}

interface PartsObject {
  parts: {
    [key: string]: {
      chordNoteObject: ChordNoteObject[];
      order: number;
      smallName: string;
      selectedRange: number[];
    };
  };
  numofParts?: number;
}

const solfege = ["do", "re", "mi", "fa", "so", "la", "ti"];
const sharpSolfege = ["di", "ri", "fi", "si", "li"];
const flatSolfege = ["re", "me", "se", "le", "te"];
const sharpSolfegeMap = { 0: "di", 1: "ri", 3: "fi", 4: "si", 5: "li" };
const flatSolfegeMap = { 1: "ra", 2: "me", 4: "se", 5: "le", 6: "te" };

/**
 * The rhythm syllable for one note.
 *
 * @param offsetInMeasure - where the note starts, in 32nd-note units from the
 *   barline. createConcatString's `tsCount` is exactly this.
 * @param beatUnits - length of one beat in 32nd-note units (8 for a quarter).
 * @param tsPerMeasure - length of a measure, same units. Only needed so beat
 *   numbers wrap: a note long enough to run past the barline carries on into
 *   beat 1 of the next measure, not a beat 4 of a 3/4 measure.
 *
 * Resolution order: a named figure wins outright (so a system can spell out
 * anything, rests included), then rests, then the note's metric position -
 * decorated for however many further downbeats the note runs through.
 *
 * The positional label comes from the beat rule when the note starts on a beat
 * and fills exactly one, and otherwise from its slot on the sixteenth grid.
 * That is what makes an eighth read "ti" on the beat and "ki" off it under
 * Kodaly, and "1" or "&" under counting, and it generalises to figures nobody
 * has enumerated. Deriving it from the *starting* position rather than from
 * duration is what keeps a beat-long note that straddles the beat - the quarter
 * inside the syncopation figure - from claiming the downbeat's name.
 */
/** What the resolver needs of the meter: its beat, its bar, and eighths to a beat. */
type SyllableMeter = { beatUnits: number; tsPerMeasure: number; subdivision: number };

function rhythmSyllableFor(
  note: ChordNoteObject,
  offsetInMeasure: number,
  meter: SyllableMeter,
  system: SyllableSystem
): string {
  const { beatUnits, tsPerMeasure } = meter;
  // Compound meter divides the beat in three. A set with no words for that is
  // read in Counting, whole - not its beat word with Counting's slots.
  const compound = meter.subdivision === 3;
  const active = compound && !system.compoundSlots ? counting : system;
  const slots = compound ? active.compoundSlots! : active.slots;
  const beatsPerMeasure = Math.max(1, Math.round(tsPerMeasure / beatUnits));
  const beatNumberAt = (beatIndex: number) =>
    (((beatIndex % beatsPerMeasure) + beatsPerMeasure) % beatsPerMeasure) + 1;

  // Beats whose downbeat falls strictly inside this note. A quarter never
  // crosses one; a half crosses one; a whole crosses three.
  const firstBeat = Math.floor(offsetInMeasure / beatUnits);
  const lastBeat = Math.floor(
    (offsetInMeasure + note.noteLength - 1) / beatUnits
  );
  const crossedBeats: number[] = [];
  for (let b = firstBeat + 1; b <= lastBeat; b++) {
    crossedBeats.push(beatNumberAt(b));
  }

  const position: PositionContext = {
    beatNumber: beatNumberAt(firstBeat),
    beatsPerMeasure,
    offsetInMeasure,
    beatUnits,
    noteLength: note.noteLength,
    patternIndex: note.patternIndex ?? 0,
    rest: note.rhythm?.rest === true,
    crossedBeats,
  };

  const onBeat = offsetInMeasure % beatUnits === 0;
  // Each division of the beat is two sixteenth slots: four to a quarter beat,
  // six to a dotted-quarter one. From the subdivision, not the slot count.
  const slotWidth = beatUnits / (meter.subdivision * 2);
  const slot = Math.floor((offsetInMeasure % beatUnits) / slotWidth);
  // An eighth on the beat or off it, where the system gives eighths words of
  // their own (simple meter only: compound eighths are its slots).
  const eighthWord =
    !compound && active.eighths && note.noteLength === beatUnits / 2 && (slot === 0 || slot === 2)
      ? active.eighths[slot / 2]
      : undefined;
  const startLabel =
    onBeat && note.noteLength >= beatUnits
      ? resolveSyllable(active.beat, position)
      : resolveSyllable(eighthWord ?? slots[slot % slots.length], position);

  const ctx: SyllableContext = { ...position, startLabel };

  const named = note.rhythm?.name ? active.byName[note.rhythm.name] : undefined;
  const fromName = named?.[note.patternIndex ?? 0];
  if (fromName !== undefined) return resolveSyllable(fromName, ctx);

  if (note.rhythm?.rest) return resolveSyllable(active.rest, ctx);

  return crossedBeats.length
    ? resolveSyllable(active.sustain, ctx)
    : startLabel;
}

/**
 * The syllables a system gives one figure, written from the downbeat of a 4/4
 * bar - what the syllable editor previews, through the same resolver the
 * exercises use, so the preview cannot say one thing and the page another.
 */
export function syllablesForFigure(rhythm: Rhythm, system: SyllableSystem): string[] {
  // From the downbeat of a 4/4 bar, or of a 6/8 bar for a compound figure.
  const meter = resolveMeter(rhythm.meterKind === "compound" ? "6/8" : "4/4");
  let offset = 0;
  return rhythm.meterValue.map((value, patternIndex) => {
    const noteLength = Math.round(value * 32);
    const note = {
      noteLength,
      patternIndex,
      // A pattern marks its rests note by note, as the generator splits it:
      // "z4" is the eighth rest of eighthRestEighth.
      rhythm: { name: rhythm.name, rest: rhythm.rest || String(rhythm.abcValue[patternIndex]).startsWith("z") },
    } as unknown as ChordNoteObject;
    const syllable = rhythmSyllableFor(note, offset, meter, system);
    offset += noteLength;
    return syllable;
  });
}

/**
 * Only the system's id crosses the wire - a SyllableSystem holds functions,
 * which would not survive JSON. An unrecognised id falls back to the default
 * rather than throwing, so an old shared link still renders; it is loud about
 * it, because silently reading Kodaly when you asked for counting is the kind
 * of thing that takes an hour to spot.
 */
function resolveSyllableSystem(id: unknown, custom?: unknown): SyllableSystem {
  // A teacher's own sets travel with the request as data (one set the old
  // way, or their Syllables and Counting). Checked again here: they came from
  // the page, and a bad one falls back to the built-in system.
  const own = prefsSetFor(custom, id);
  if (own) return customSyllableSystem(own);
  if (isSyllableSystemId(id)) return syllableSystems[id];
  // "custom" was "Mine": with no set to read, it is Kodály.
  return defaultSyllableSystem;
}

/**
 * Everything needed to write the exercise out again, without generating a new
 * one: the notes as they were chosen, and which staff they go on.
 *
 * Plain data, because unison generates on the server and only what survives
 * JSON reaches the page. Syllables are written INTO the score (they are ABC
 * annotations, one per note), so the page can turn them off but could never
 * turn Kodaly into counting - it had no notes to re-label from. A practice run
 * wanting counting on its repeats had to write the whole run in counting, which
 * is what stopped anyone reading the first pass in Kodaly.
 */
export type UnisonScore = {
  staff: "pitched" | "rhythm";
  partsObject: PartsObject;
  timeSig: { name: string; tsPerMeasure: number; beatUnits?: number };
  /** Pitched staff only. */
  key?: string;
  clef?: string;
  /**
   * Printed dynamics (dynamics.ts), pitched staff only. Kept with the notes so
   * a re-label, a link or a change of set keeps or redraws them without a new
   * exercise.
   */
  dynamics?: PlacedDynamic[];
  /**
   * The chord progression the line was written over (unison-progressions.ts),
   * bar by bar, one or two chord names a bar. Unset when the older walk wrote
   * it. What a play-along's bass plays.
   */
  harmony?: string[][];
};

export type UnisonDisplay = {
  showSolfege?: boolean;
  /** Which lyric goes under the notes. Movable-do solfège when unset. */
  lyricSystem?: LyricSystem;
  showRhythmSyllables?: boolean;
  syllableSystemId?: string;
  /** The teacher's own set, when `syllableSystemId` is "custom". */
  customSyllables?: unknown;
  /** How a minor key is sung in movable do: la-based (the default) or do-based. */
  minorSolfege?: MinorSolfege;
};

/** Write a generated exercise as ABC, with the annotations asked for. */
export function assembleUnisonAbc(
  score: UnisonScore,
  display: UnisonDisplay
): string {
  const { partsObject, timeSig } = score;
  const showRhythmSyllables = display.showRhythmSyllables === true;
  const tuneBody = createConcatString(partsObject, {
    timeSig,
    // Rhythm-only has no scale degrees to name.
    showSolfege: score.staff === "pitched" && display.showSolfege === true,
    lyricSystem: display.lyricSystem,
    minorSolfege: display.minorSolfege,
    key: score.key,
    showRhythmSyllables,
    syllableSystem: resolveSyllableSystem(display.syllableSystemId, display.customSyllables),
    dynamics: score.staff === "pitched" ? score.dynamics : undefined,
  });

  // Syllables ride as annotations, whose default 12pt is sized for chord
  // symbols above the staff. At that size adjacent syllables under a short
  // note collide - "syn" and "co" touch at 0px under an eighth-quarter pair.
  const annotationFont = showRhythmSyllables
    ? `%%annotationfont Helvetica 10\n`
    : "";

  if (score.staff === "rhythm") {
    // clef=perc is what puts the synth on the percussion kit (MIDI program
    // 128), which in turn is what makes %%percmap take effect. %%MIDI beat with
    // equal values removes abcjs's default downbeat accent so every stroke is
    // identical; 127 is the maximum velocity, because the claves sample is
    // intrinsically quiet (raw peak 0.16 against a piano note's 0.3-0.5).
    return (
      `X:1 \n` +
      `M:${timeSig.name}\n` +
      `L:1/32\n` +
      `%%percmap ${RHYTHM_STAFF_NOTE} ${RHYTHM_STAFF_DRUM} normal\n` +
      `%%MIDI beat 127 127 127 1\n` +
      annotationFont +
      // Stems up, as rhythm is written: on the one line abcjs would turn
      // them down (the note sits on the middle line).
      `V:U stem=up\n` +
      `K:C clef=perc stafflines=1 \n` +
      `%            End of header, start of tune body: \n` +
      `${tuneBody}`
    );
  }

  let headerString = "";
  for (const partName of Object.keys(partsObject.parts)) {
    headerString += `V:${partsObject.parts[partName].smallName}\n`;
  }

  return (
    `X:1 \n` +
    `M:${timeSig.name}\n` +
    `L:1/32\n` +
    // Always emitted, even for the default piano, so changing instrument
    // later is a replacement rather than an insertion into a header whose
    // exact shape would have to be known. Same reasoning as the choral
    // assembler.
    `%%MIDI program 0\n` +
    annotationFont +
    `%%score \n` +
    `${headerString}` +
    `K: ${score.key} clef=${clefFor(score.clef)} \n` +
    `%            End of header, start of tune body: \n` +
    `${score.clef === "treble-8" ? octaveUp(tuneBody) : tuneBody}`
  );
}

/**
 * A tenor's treble-8 clef: abcjs draws the 8 but places the notes as
 * written, so they are written an octave up (where a tenor reads them) and
 * played an octave down (transpose=-12), as the Choral page writes its
 * tenors (types.ts ClefType.TrebleOctaveUp). The range and the generator stay
 * in sounding pitch.
 */
const clefFor = (clef: string | undefined) => (clef === "treble-8" ? "treble-8 transpose=-12" : clef);

/** Every note of an ABC tune body an octave higher; annotations ("..."), decorations (!mf!), inline fields and lyric lines (w:) untouched. */
export function octaveUp(body: string): string {
  return body
    .split("\n")
    .map((line) =>
      /^\s*[A-Za-z]:/.test(line)
        ? line
        : line.replace(/("[^"]*"|![^!]*!|\[[A-Za-z]:[^\]]*\])|([\^_=]*)([A-Ga-g])([,']*)/g, (m, kept, acc, letter, marks) => {
            if (kept) return kept;
            if (marks.startsWith(",")) return acc + letter + marks.slice(1);
            if (letter === letter.toUpperCase()) return acc + letter.toLowerCase() + marks;
            return acc + letter + marks + "'";
          }),
    )
    .join("\n");
}

const QUARTER = 8;

/**
 * Lengths one compound-meter note can be written at, longest first: dotted
 * whole, dotted half, half, dotted quarter, quarter, eighth, sixteenth. 36 -
 * 9/8's whole bar, or 12/8's held cadence - is none of them, so it is written
 * as a dotted half tied to a dotted quarter: split at the beat.
 */
const COMPOUND_WRITABLE = [48, 24, 16, 12, 8, 4, 2];
const writableCompoundLength = (units: number) => COMPOUND_WRITABLE.find((w) => w <= units) ?? units;

/**
 * Whether the beam stops after this note in compound meter. A beam shows the
 * dotted-quarter beat, so it stops at each one; only eighths and shorter carry
 * a beam, so it stops either side of a quarter or longer; and a rest ends it.
 * Simple meter keeps its own rule, unchanged byte for byte.
 */
function compoundBeamBreaks(
  note: ChordNoteObject,
  segment: number,
  next: ChordNoteObject | undefined,
  tsCount: number,
  beatUnits: number
): boolean {
  if (tsCount % beatUnits === 0) return true;
  if (!note.rhythm?.pattern || note.rhythm?.rest || segment >= QUARTER) return true;
  return !next || next.rhythm?.rest === true || next.noteLength >= QUARTER;
}

/**
 * The score with dynamics drawn from `set` at each phrase start, or with none
 * when the set is empty (Off) or the staff is the rhythm staff.
 */
export function withDynamics(
  score: UnisonScore,
  set: DynamicMark[],
  random: () => number = Math.random
): UnisonScore {
  if (score.staff !== "pitched" || set.length === 0) {
    const plain = { ...score };
    delete plain.dynamics;
    return plain;
  }
  const notes = Object.values(score.partsObject.parts)[0]?.chordNoteObject ?? [];
  return {
    ...score,
    dynamics: drawDynamics(phraseStarts(notes, score.timeSig.tsPerMeasure), set, random),
  };
}

/** The accidental the key signature puts on a note's letter: "^", "_", or "=" for none. */
function keyAccidentalFor(key: string | undefined, noteKey: string): string {
  const sig = keySignatures[key ?? "C"];
  const letter = "CDEFGAB".indexOf(noteKey.replace(/[^A-Ga-g]/g, "").toUpperCase());
  if (!sig || letter < 0) return "=";
  const degree = (letter - (sig.rootOffset ?? 0) + 7) % 7;
  if (sig.sharps?.includes(degree)) return "^";
  if (sig.flats?.includes(degree)) return "_";
  return "=";
}

function createConcatString(
  partsObject: PartsObject,
  params: {
    timeSig: { name: string; tsPerMeasure: number; beatUnits?: number };
    showSolfege: boolean;
    /** Which lyric the `w:` line carries. Movable do when unset. */
    lyricSystem?: LyricSystem;
    /** The key: the lyric systems that name pitches, and restating the signature after an accidental. */
    key?: string;
    /** Movable do in a minor key: la-based (the default) or do-based. */
    minorSolfege?: MinorSolfege;
    showRhythmSyllables?: boolean;
    syllableSystem?: SyllableSystem;
    /** Marks to print, by note index (dynamics.ts). */
    dynamics?: PlacedDynamic[];
  }
) {
  var concatString = "";
  const dynamicAt = new Map((params.dynamics ?? []).map((d) => [d.at, d.mark]));
  const meter = resolveMeter(params.timeSig);
  /** One beat in 32nds, from the meter model: beams and syllables follow it. */
  const beatUnits = meter.beatUnits;
  const compound = meter.kind === "compound";

  Object.keys(partsObject.parts).forEach((part: string) => {
    var singlePartObject = partsObject.parts[part];
    var measureString = "";
    var tsCount = 0;
    let activeAccidentals = new Map<string, string>();
    // A note split across a barline becomes several ABC note elements, and the
    // w: lyric line gets one slot per element - so the solfege pass below has
    // to know how many each note produced or every later syllable shifts left.
    const tiedContinuations: number[] = [];

    if (partsObject.numofParts && partsObject.numofParts > 1) {
      concatString += `[V:${part}] `;
    }

    singlePartObject.chordNoteObject.forEach(
      (note: ChordNoteObject, index: number) => {
        if (tsCount === 0) {
          measureString = "";
          activeAccidentals.clear();
        }

        let processedNoteName = note.name;
        const accidentalMatch = note.name.match(/[_^=]+/);
        const currentAccidental = accidentalMatch ? accidentalMatch[0] : null;
        const noteKey = currentAccidental
          ? note.name.replace(currentAccidental, "")
          : note.name;

        const lastAppliedAccidental = activeAccidentals.get(noteKey);

        // A rest keeps the name of the note before it but prints as z, so it
        // writes no accidental: counted, a rest after ^A left the next ^A in
        // the bar bare, printed as A while the w: line sang fi (3 December 2026).
        if (note.rhythm?.rest) {
          // nothing: the bar's accidentals stand as they are
        } else if (currentAccidental) {
          if (lastAppliedAccidental !== currentAccidental) {
            activeAccidentals.set(noteKey, currentAccidental);
            processedNoteName = note.name;
          } else {
            processedNoteName = noteKey;
          }
        } else if (lastAppliedAccidental) {
          // A plain note after an accidental on the same letter in this bar:
          // the bar still carries that accidental, so write the key's own
          // back. That is a natural only where the key leaves the letter
          // alone: in E flat, B natural then B flat in one bar printed as two
          // B naturals while the w: line sang si, so (3 December 2026).
          const own = keyAccidentalFor(params.key, noteKey);
          if (lastAppliedAccidental !== own) {
            processedNoteName = own + noteKey;
            activeAccidentals.set(noteKey, own);
          }
        }

        // Rhythm syllables ride as ABC annotations rather than a w: lyric
        // line, because lyrics skip rests entirely (abc_parse.js) and the rest
        // needs to carry a syllable too.
        //
        // Computed once, from the note's whole length, and printed on the
        // attack. A tied continuation is not re-articulated so it carries no
        // syllable - and since a sustain already names the beats it runs
        // through, the attack still says where the note lands ("3_(1)").
        const syllable = params.showRhythmSyllables
          ? rhythmSyllableFor(
              note,
              tsCount,
              { beatUnits, tsPerMeasure: params.timeSig.tsPerMeasure, subdivision: meter.subdivision },
              params.syllableSystem ?? defaultSyllableSystem
            )
          : "";

        // A note longer than the room left in the measure is written as tied
        // notes either side of the barline. The generator only produces one
        // when ties are enabled, so ordinarily this runs a single pass. In
        // compound meter a length no single note can show (36) is also split,
        // at the beat, inside the bar.
        let lengthLeft = note.noteLength;
        let isAttack = true;
        let segments = 0;
        const next = singlePartObject.chordNoteObject[index + 1];

        while (lengthLeft > 0) {
          segments++;
          const roomInMeasure = params.timeSig.tsPerMeasure - tsCount;
          let segment = compound
            ? writableCompoundLength(Math.min(lengthLeft, roomInMeasure))
            : Math.min(lengthLeft, roomInMeasure);
          // 4/4 shows the middle of the bar: a note that starts off the beat
          // and runs past beat 3 is tied there (Gould, Behind Bars). Ti ta ti
          // from beat 2 reads 8 8~8 8, beamed per beat, not 8 4 8 (Blaine,
          // 10 December 2026). One that starts on a beat (q h q) stays whole.
          const half = params.timeSig.tsPerMeasure / 2;
          if (
            !compound &&
            params.timeSig.tsPerMeasure === 4 * beatUnits &&
            tsCount % beatUnits !== 0 &&
            tsCount < half &&
            tsCount + segment > half
          ) {
            segment = half - tsCount;
          }
          const isFinalSegment = segment === lengthLeft;

          if (isAttack && syllable) measureString += `"_${syllable}"`;
          // A dynamic rides on the attack, as an ABC decoration: !mf!C8.
          const mark = dynamicAt.get(index);
          if (isAttack && mark) measureString += `!${mark}!`;

          if (note.rhythm?.rest) {
            // Rests are not tied; a split rest is just two rests.
            measureString += `z${segment} `;
          } else {
            // A tie inside the bar: the accidental already stands, so it is not printed twice.
            const inBarTie = !isAttack && tsCount !== 0;
            measureString += `${inBarTie ? processedNoteName.replace(/^[_^=]+/, "") : processedNoteName}${segment}`;
            if (!isFinalSegment) measureString += "-";
          }

          lengthLeft -= segment;
          tsCount += segment;
          isAttack = false;

          // Insert a space at every beam-group boundary so abcjs beams notes
          // correctly within each beat. Simple time breaks at each quarter-note
          // beat and after every non-pattern note (quarter, half, whole);
          // compound time follows compoundBeamBreaks. The barline "|" already
          // breaks beams at measure boundaries.
          if (
            compound
              ? compoundBeamBreaks(note, segment, isFinalSegment ? next : undefined, tsCount, beatUnits)
              : tsCount % beatUnits === 0 || !note.rhythm?.pattern
          ) {
            measureString += " ";
          }

          if (tsCount >= params.timeSig.tsPerMeasure) {
            concatString += measureString + "|";
            measureString = "";
            activeAccidentals.clear();
            tsCount = 0;
          }
        }

        tiedContinuations[index] = segments - 1;
      }
    );

    // A measure only reaches concatString when it completes. Anything left
    // over means the note list did not fill its last measure; emit it rather
    // than dropping it, so a short exercise is visible instead of blank.
    if (measureString.trim().length > 0) {
      concatString += measureString + "|";
      measureString = "";
    }

    concatString += "\n";

    if (params.showSolfege) {
      let solfegeString = "w: ";
      singlePartObject.chordNoteObject.forEach(
        (note: ChordNoteObject, index: number) => {
        // ABC aligns lyrics to notes only - a rest consumes no slot - so
        // emitting a token here would shift every later syllable one note left.
        if (note.rhythm?.rest) return;

        let syllable = "";
        const accidentalMatch = note.name.match(/[_^=]+/);
        const accidental = accidentalMatch ? accidentalMatch[0] : null;
        const system = params.lyricSystem ?? "movable";

        if (system === "movable") {
          // A natural alters too: it lowers a degree the key sharpens (F
          // natural in G is te) and raises one the key flattens (B natural in
          // F is fi). Read as no accidental at all, te printed "ti".
          const keyObject = keySignatures[params.key ?? "C"];
          const natural = accidental === "=";
          const naturalRaises = natural && !!keyObject?.flats?.includes(note.degree);
          const naturalLowers = natural && !!keyObject?.sharps?.includes(note.degree);
          if (String(params.key ?? "").trim().endsWith("m")) {
            // Minor: la- or do-based, the teacher's choice (solfege.ts).
            const alter =
              accidental === "^" || accidental === "^^" || naturalRaises
                ? ("sharp" as const)
                : accidental === "_" || accidental === "__" || naturalLowers
                  ? ("flat" as const)
                  : null;
            syllable = minorSyllable(note.degree, alter, minorSolfegeFrom(params.minorSolfege));
          } else if (accidental === "^" || accidental === "^^" || naturalRaises) {
            syllable =
              sharpSolfegeMap[note.degree as keyof typeof sharpSolfegeMap] ||
              solfege[note.degree];
          } else if (accidental === "_" || accidental === "__" || naturalLowers) {
            syllable =
              flatSolfegeMap[note.degree as keyof typeof flatSolfegeMap] ||
              solfege[note.degree];
          } else {
            syllable = solfege[note.degree];
          }
        } else {
          // Fixed do and note names both name the PITCH, so they need the
          // accidental actually in force - the note's own, or the key's, which
          // is not written on the note at all. `=` is a natural, which cancels
          // the key's.
          const alteration =
            accidental === "^" || accidental === "^^"
              ? ("sharp" as const)
              : accidental === "_" || accidental === "__"
                ? ("flat" as const)
                : accidental === "="
                  ? null
                  : alterationOf(
                      { degree: note.degree, accidental: null },
                      params.key ?? "C"
                    );
          syllable =
            system === "fixed"
              ? fixedDoFor(note.pitchValue, alteration)
              : noteNameFor(note.pitchValue, alteration);
        }
        solfegeString += syllable + " ";
        // "_" holds the previous syllable over the next note element, which is
        // exactly what a tied continuation needs: one syllable, sung through.
        solfegeString += "_ ".repeat(tiedContinuations[index] ?? 0);
      });
      concatString += solfegeString + "\n";
    }
  });

  return concatString;
}

/** The single line of a 1-line staff sits at pitch 6, which abcjs writes as `B`.
 *  Every rhythm-only note uses it, and %%percmap turns it into a snare hit. */
const RHYTHM_STAFF_NOTE = "B";

/** GM percussion voice for the rhythm staff. Claves has the sharpest onset of
 *  the usable drums in FluidR3_GM - 4.6ms to peak against acoustic-snare's
 *  12.4ms - and decays in 358ms, so consecutive eighth notes stay distinct
 *  instead of smearing. */
const RHYTHM_STAFF_DRUM = "claves";

/**
 * Builds a rhythm-only exercise: a one-line percussion staff with no pitches,
 * every note sounding as an identical acoustic snare stroke.
 *
 * Rhythm durations are already chosen independently of pitch, so this skips the
 * whole chord/voice-leading engine and only runs the rhythm generator. It reuses
 * createConcatString unchanged -- that function reads only name, noteLength and
 * rhythm off each note, so a fixed pitch is all it needs.
 */
function createRhythmOnlySr(params: any) {
  const timeSig = params.timeSig;
  const measures = params.measures;

  const numCadences = Math.ceil(measures / 4);
  const selectedCadences: Cadence[] = Array(numCadences).fill({ type: "V-I" });

  // generateRandomRhythm throws when it cannot fill the measures; unison is the
  // only caller with a ties toggle, so it adds that hint to the message.
  let randRhythmObjects;
  try {
    randRhythmObjects = generateRandomRhythm(
      timeSig,
      measures,
      params.rhythms,
      selectedCadences,
      true, // disable the "quarter note or longer" filter
      params.allowTiesAcrossBarline === true
    );
  } catch (err) {
    if (err instanceof SettingsError) throw err;
    const base = err instanceof Error ? err.message : "Rhythm generation failed.";
    throw new Error(withTiesHint(base, params.allowTiesAcrossBarline === true));
  }

  if (!randRhythmObjects || randRhythmObjects.length === 0) {
    throw new Error(`The selected rhythms can't fill a ${timeSig.name} measure.`);
  }

  const chordNoteObject = randRhythmObjects.map((rhythm) => ({
    partName: "Unison",
    noteLength: rhythm.totalValue,
    name: RHYTHM_STAFF_NOTE,
    degree: 0,
    pitchValue: 0,
    chord: null,
    rhythm: rhythm,
    isPatternStart: rhythm.isPatternStart === true,
    isPatternEnd: rhythm.isPatternEnd === true,
    patternIndex: rhythm.patternIndex ?? null,
  }));

  const partsObject = {
    numofParts: 1,
    parts: {
      Unison: {
        order: 0,
        smallName: "U",
        selectedRange: [0, 0],
        chordNoteObject,
      },
    },
  };

  const score: UnisonScore = {
    staff: "rhythm",
    partsObject: partsObject as PartsObject,
    timeSig,
  };
  const renderedString = assembleUnisonAbc(score, params);

  return [renderedString, [], score];
}

/**
 * The ABC prefix that alters a degree, given what the key already does to it -
 * the rule generateChord uses. Sharpening a degree the key already sharpens is
 * a double sharp; sharpening one the key flattens is a natural.
 */
function alterationPrefix(
  degree: number,
  kind: "sharp" | "flat",
  keyObject: { sharps?: number[]; flats?: number[] } | undefined
): string {
  const keySharps = keyObject?.sharps ?? [];
  const keyFlats = keyObject?.flats ?? [];
  if (kind === "sharp") {
    if (keySharps.includes(degree)) return "^^";
    if (keyFlats.includes(degree)) return "=";
    return "^";
  }
  if (keySharps.includes(degree)) return "=";
  if (keyFlats.includes(degree)) return "__";
  return "_";
}

/** Which way a written note is altered from the key, if at all. */
function alterationOfName(
  note: { name: string; degree: number },
  keyObject: { sharps?: number[]; flats?: number[] } | undefined
): "sharp" | "flat" | null {
  const prefix = note.name.match(/^[_^=]+/)?.[0] ?? "";
  if (prefix.startsWith("^")) return "sharp";
  if (prefix.startsWith("_")) return "flat";
  if (prefix === "=") {
    // A natural raises a degree the key flattens, and lowers one it sharpens.
    if (keyObject?.flats?.includes(note.degree)) return "sharp";
    if (keyObject?.sharps?.includes(note.degree)) return "flat";
  }
  return null;
}

/**
 * Put in each selected chromatic note the chords did not produce, as a
 * chromatic passing or neighbour tone.
 *
 * Four of the ten chromatic degrees the picker offers - sharp 2, sharp 6,
 * flat 2 and flat 5 - have no chord that carries them with nothing else
 * altered, so the chord walk can never write them: 0 in 40 exercises each.
 * The others it writes most of the time, but not always.
 *
 * So after the line exists: a note may be replaced by the altered degree when
 * the line already moves by step through it in the direction it resolves. For
 * a sharp - which resolves up - the note after is one step above, and the note
 * before is the same letter (re re mi becomes re ri mi) or that step above
 * (mi re mi becomes mi ri mi). A flat mirrors it downward. The rhythm is
 * untouched, the leap rules cannot be broken - every move is a half step - and
 * the resolution rule is met by construction.
 *
 * Declines where the line offers no such place. Never adds a second of any
 * degree: this is a floor, not a quota.
 */
export function placeMissingChromatics(
  notes: ChordNoteObject[],
  opts: {
    sharps: Set<number>;
    flats: Set<number>;
    key: string;
    noteList: Note[];
    random?: () => number;
    /** No note before this index is altered (the diatonic first phrase over a progression). */
    from?: number;
    /** The exercise's range (noteArray indices): an altered note never goes outside it. */
    range?: { min: number; max: number };
  }
): number {
  const keyObject = keySignatures[opts.key];
  const random = opts.random ?? Math.random;
  const present = { sharp: new Set<number>(), flat: new Set<number>() };
  for (const n of notes) {
    if (n.rhythm?.rest) continue;
    const kind = alterationOfName(n, keyObject);
    if (kind) present[kind].add(n.degree);
  }

  let placed = 0;
  const wanted: ["sharp" | "flat", number][] = [
    ...[...opts.sharps].filter((d) => !present.sharp.has(d)).map((d) => ["sharp", d] as ["sharp", number]),
    ...[...opts.flats].filter((d) => !present.flat.has(d)).map((d) => ["flat", d] as ["flat", number]),
  ];
  for (const [kind, degree] of wanted) {
    const dir = kind === "sharp" ? 1 : -1;
    const spots: { index: number; pitch: number }[] = [];
    for (let i = Math.max(1, opts.from ?? 1); i + 1 < notes.length; i++) {
      const [prev, cur, next] = [notes[i - 1], notes[i], notes[i + 1]];
      if (prev.rhythm?.rest || cur.rhythm?.rest || next.rhythm?.rest) continue;
      // Never on top of an alteration already there, and never beside one: the
      // note after is this one's resolution, and the note before may be
      // resolving INTO this spot. Placed next to a te, a li "resolved" to B
      // flat; placed after a le, a te overwrote the le's resolution.
      if (alterationOfName(cur, keyObject)) continue;
      if (alterationOfName(prev, keyObject) || alterationOfName(next, keyObject)) continue;
      // The pitch that would be altered: the one the next note is a step past.
      const pitch = next.pitchValue - dir;
      const base = opts.noteList.find((n) => n.pitchValue === pitch);
      if (!base || base.degree !== degree) continue;
      // Inside the range, like every other note: placed below low so it wrote
      // a written F sharp under a clarinet's lowest note (7 October 2026).
      if (opts.range && (pitch < opts.range.min || pitch > opts.range.max)) continue;
      if (prev.pitchValue !== pitch && prev.pitchValue !== next.pitchValue) continue;
      spots.push({ index: i, pitch });
    }
    if (spots.length === 0) continue;
    const { index, pitch } = spots[Math.floor(random() * spots.length)];
    const base = opts.noteList.find((n) => n.pitchValue === pitch)!;
    notes[index] = {
      ...notes[index],
      pitchValue: pitch,
      degree,
      name: alterationPrefix(degree, kind, keyObject) + base.name.replace(/^[_^=]+/, ""),
    };
    placed++;
  }
  return placed;
}

/** How much harder a chord carrying a selected altered note is reached for. */
const CHROMATIC_WEIGHT = 8;

/**
 * The minor tonic borrowed into major - C Eb G in C - the one chord that
 * carries flat 3 with nothing else altered. Unison's own: the choral chord
 * list and its presets never see it.
 */
const BORROWED_MINOR_TONIC: Chord = {
  name: "u_borrowed_i",
  symbol: "i",
  root: 0,
  chordFamily: "u_borrowed_i",
  triadNotes: [0, 2, 4],
  nextChordPossibilities: [
    { name: "4", weight: 40 },
    { name: "5", weight: 40 },
    { name: "1", weight: 20 },
  ],
  type: "tonic",
  sharpScaleDegree: undefined,
  flatScaleDegree: 2,
  baseMultiplier: 1,
} as Chord;

/**
 * Generate a unison exercise, and try again if it leaves out a chromatic note
 * the reader selected.
 *
 * Most selected altered notes appear on the first try - the chords that carry
 * them are reached for, and a passing or neighbour tone fills in the rest - but
 * the ones with no chord of their own depend on the line happening to move by
 * step through them. Sharp 6 was in 11 exercises of 30 on one try. A
 * generation takes milliseconds, so a few more tries cost nothing, and an
 * exercise for drilling li without a li in it is the bug this was reported as.
 *
 * Keeps the attempt missing the fewest, so it never does worse than one try.
 * Each attempt gets its own copy of the params: generation converts the
 * degree sets in place, and a second pass over the same object would convert
 * them again.
 */
export function createNewSr(params: any) {
  // The proportions arrive straight from /api/generate: finite and bounded, or dropped.
  if (params && typeof params === "object") cleanProportionParams(params);
  if (params && typeof params === "object") params = drawAltered(params);
  const wantSharps = new Set<number>(
    Array.from(params?.selectedSharpDegrees ?? []).map((d: any) => (Number(d) - 1) % 12)
  );
  const wantFlats = new Set<number>(
    Array.from(params?.selectedFlatDegrees ?? []).map((d: any) => (Number(d) - 1) % 12)
  );
  if (params?.rhythmOnly || (wantSharps.size === 0 && wantFlats.size === 0)) {
    return createNewSrOnce(params);
  }
  /**
   * How far short an attempt falls: each selected altered note missing, and
   * each altered note that does not resolve the way it was altered - a sharp
   * up a step, a flat down one. Both are generator faults a reader would learn
   * from, so an attempt with either is kept only if nothing better turns up.
   * The walk resolves every altered note it writes; the last few that do not
   * come from the older note-picking path at the edge of the range.
   */
  const missingFrom = (result: any): number => {
    const score = result?.[2] as UnisonScore | undefined;
    if (!score) return Infinity;
    const keyObject = keySignatures[score.key ?? "C"];
    const seen = { sharp: new Set<number>(), flat: new Set<number>() };
    let unresolved = 0;
    let altered = 0;
    for (const part of Object.values(score.partsObject.parts)) {
      const notes = part.chordNoteObject.filter((n) => !n.rhythm?.rest);
      notes.forEach((n, k) => {
        const kind = alterationOfName(n, keyObject);
        if (!kind) return;
        seen[kind].add(n.degree);
        if (notes[k - 1]?.pitchValue !== n.pitchValue) altered++;
        let j = k + 1;
        while (notes[j] && notes[j].pitchValue === n.pitchValue) j++;
        if (notes[j] && notes[j].pitchValue - n.pitchValue !== (kind === "sharp" ? 1 : -1)) {
          unresolved++;
        }
      });
    }
    return (
      [...wantSharps].filter((d) => !seen.sharp.has(d)).length +
      [...wantFlats].filter((d) => !seen.flat.has(d)).length +
      unresolved +
      // More than `alteredMax` (alteredDraw) is short the other way.
      (typeof params.alteredMax === "number" ? Math.max(0, altered - params.alteredMax) : 0)
    );
  };
  let best: any = null;
  let bestMissing = Infinity;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < CHROMATIC_ATTEMPTS && bestMissing > 0; attempt++) {
    try {
      const result = createNewSrOnce(structuredClone(params));
      const missing = missingFrom(result);
      if (missing < bestMissing) {
        best = result;
        bestMissing = missing;
      }
    } catch (e) {
      lastError = e;
    }
  }
  if (best) return best;
  throw lastError;
}

/**
 * `alteredDraw: { chance, max }`: the selected altered notes are allowed, not
 * drilled. Each exercise carries one of them (drawn) with probability
 * `chance`, at most `max` times, and none otherwise. TMEA Level IV: the chart
 * allows fi and si, and none of the twelve past Area melodies (2014-2024) has
 * an accidental (Blaine, 10 December 2026).
 */
function drawAltered(params: any, random: () => number = Math.random): any {
  const d = params.alteredDraw;
  if (!d || typeof d !== "object") return params;
  const chance = Number.isFinite(d.chance) ? Math.min(1, Math.max(0, d.chance)) : 1;
  const max = Number.isFinite(d.max) ? Math.max(1, Math.round(d.max)) : 1;
  const sharps = Array.from(params.selectedSharpDegrees ?? []).map((v) => ({ kind: "sharp" as const, v }));
  const flats = Array.from(params.selectedFlatDegrees ?? []).map((v) => ({ kind: "flat" as const, v }));
  const all = [...sharps, ...flats];
  const out = { ...params, alteredDraw: undefined, selectedSharpDegrees: [], selectedFlatDegrees: [] };
  if (!all.length || random() >= chance) return out;
  const pick = all[Math.floor(random() * all.length)];
  return {
    ...out,
    alteredMax: max,
    [pick.kind === "sharp" ? "selectedSharpDegrees" : "selectedFlatDegrees"]: [pick.v],
  };
}

/** Rhythms tried for a line over a chord progression before the older walk writes it. */
const PROGRESSION_RHYTHMS = 6;
/** Draws of a line over the same rhythm before one that stays on one pitch is kept. */
const ONE_PITCH_DRAWS = 8;

/** Tries for an exercise that has every selected chromatic note. See createNewSr. */
const CHROMATIC_ATTEMPTS = 6;

function createNewSrOnce(params: any) {
  try {
    // console.log("=== UNISON SIGHT READING GENERATION START ===");
    // console.log("🔍 Initial params received:", {
    //   selectedRhythms: params.selectedRhythms,
    //   rhythms: params.rhythms,
    //   timeSig: params.timeSig,
    //   measures: params.measures,
    //   scaleDegrees: params.scaleDegrees,
    //   selectedTimeSignature: params.selectedTimeSignature,
    //   range: params.range,
    //   key: params.key,
    //   clef: params.clef,
    //   maxSkip: params.maxSkip,
    //   chords: params.chords,
    //   partsObject: params.partsObject,
    // });

    if (!params) {
      throw new Error("No parameters provided for music generation");
    }

    // Validate critical parameters
    // console.log("🔍 Validating parameters...");

    if (!params.selectedRhythms || params.selectedRhythms.length === 0) {
      throw new SettingsError("No rhythms selected");
    }

    // Rhythm-only exercises need no key, range or scale degrees, so they branch
    // off before the pitch-related validation below.
    if (params.rhythmOnly) {
      return createRhythmOnlySr(params);
    }

    if (!params.selectedTimeSignature) {
      throw new Error("No time signature selected");
    }

    if (!params.range || typeof params.range !== "object") {
      throw new Error("Invalid range parameter");
    }

    if (!params.key) {
      throw new Error("No key specified");
    }

    // console.log("✅ Basic parameter validation passed");

    // Convert scale degrees from 1-based to 0-based
    if (params.scaleDegrees) {
      const oneBasedDegrees = Array.from(params.scaleDegrees) as number[];
      params.scaleDegrees = new Set(
        oneBasedDegrees.map((deg) => (deg - 1) % 12)
      );
      // console.log(
      //   "🔄 Converted scale degrees from",
      //   oneBasedDegrees,
      //   "to",
      //   Array.from(params.scaleDegrees)
      // );
    } else {
      params.scaleDegrees = new Set([0, 1, 2, 3, 4, 5, 6]); // Default to all degrees
    }

    if (params.selectedSharpDegrees) {
      const oneBasedSharpDegrees = Array.from(
        params.selectedSharpDegrees
      ) as number[];
      params.selectedSharpDegrees = new Set(
        oneBasedSharpDegrees.map((deg) => (deg - 1) % 12)
      );
    }

    if (params.selectedFlatDegrees) {
      const oneBasedFlatDegrees = Array.from(
        params.selectedFlatDegrees
      ) as number[];
      params.selectedFlatDegrees = new Set(
        oneBasedFlatDegrees.map((deg) => (deg - 1) % 12)
      );
    }

    // console.log("🔍 Processing chords...");
    const solfege = ["do", "re", "mi", "fa", "so", "la", "ti"];

    // console.log("📋 Import chords:", importChords);

    // These reach generateChord as GenerateChordParams, which declares them as
    // Set<number> and calls .has() on them. The client sends arrays (the params
    // travel as JSON, where a Set cannot survive), so convert here - passing the
    // array straight through threw "sharpScaleDegrees.has is not a function" the
    // moment a chord actually carried an altered scale degree.
    var sharpScaleDegrees = new Set<number>(params.selectedSharpDegrees || []);
    var flatScaleDegrees = new Set<number>(params.selectedFlatDegrees || []);

    // A chromatic note comes with the note it resolves to - a sharp up a step,
    // a flat down one - the way V/V brings V6/V in choral. Without it the line
    // cannot leave the altered note: sharp 1 selected alongside 1, 3 and 5
    // failed 28 generations in 40, because di had nowhere to go but up to re.
    for (const d of sharpScaleDegrees) (params.scaleDegrees as Set<number>).add((d + 1) % 7);
    for (const d of flatScaleDegrees) (params.scaleDegrees as Set<number>).add((d + 6) % 7);
    // Nothing selected at all: no range can help, so it does not say "range".
    if ((params.scaleDegrees as Set<number>).size === 0) throw new SettingsError(NO_NOTES_MESSAGE);


    // Flat 3 has no chord in the shared list, so it could never be written.
    // The minor tonic borrowed into major carries it with nothing else
    // altered: C Eb G in C. It is only offered when flat 3 is asked for, and it
    // leads where the borrowed chord goes - to IV and V, or home.
    const pool: Chord[] =
      flatScaleDegrees.has(2) && !String(params.key).trim().endsWith("m")
        ? [
            ...chords.map((c) =>
              ["1", "4", "5"].includes(c.name)
                ? {
                    ...c,
                    nextChordPossibilities: [
                      ...c.nextChordPossibilities,
                      { name: BORROWED_MINOR_TONIC.name, weight: 15 },
                    ],
                  }
                : c
            ),
            BORROWED_MINOR_TONIC,
          ]
        : chords;

    let filteredChords = pool.filter((chord) => {
      // always include 1 chord
      if (chord.name === "1") {
        return true;
      }

      // A chord built on an altered note belongs only when that note was
      // selected. It used to come in on any natural degree it shares, and then
      // lent its harmony to a line that could not sing its altered note: with
      // no sharps selected, V/V still steered the walk, writing fa where it
      // means fi, and "up to so" spent whole exercises swinging so-fa-so over
      // V/V and V. The chords a line implies should be the ones it can spell.
      // Minor's own chords are exempt: the raised leading tone in its V is the
      // key's, not a chromatic note to opt into.
      if (
        (chord as any).mode !== "minor" &&
        ((chord.sharpScaleDegree !== undefined && !sharpScaleDegrees?.has(chord.sharpScaleDegree)) ||
        (chord.flatScaleDegree !== undefined && !flatScaleDegrees?.has(chord.flatScaleDegree)))
      ) {
        return false;
      }

      // Include chords containing selected natural scale degrees
      if (
        Array.from(params.scaleDegrees as Set<number>).some((degree: number) =>
          chord.triadNotes.includes(degree)
        )
      ) {
        return true;
      }

      // Include chords containing selected sharp scale degrees, if the set exists
      if (
        sharpScaleDegrees?.size > 0 &&
        Array.from(sharpScaleDegrees as Set<number>).some((degree: number) =>
          chord.triadNotes.includes(degree)
        )
      ) {
        return true;
      }

      // Include chords containing selected flat scale degrees, if the set exists
      if (
        flatScaleDegrees?.size > 0 &&
        Array.from(flatScaleDegrees as Set<number>).some((degree: number) =>
          chord.triadNotes.includes(degree)
        )
      ) {
        return true;
      }

      return false;
    });


    if (filteredChords.length === 0) {
      throw new Error("No valid chords found");
    }

    // Helper function to find a chord by name
    function getChordByName(name: string): Chord | undefined {
      return filteredChords.find(
        (c) => c && typeof c === "object" && c.name === name
      );
    }

    // Update next chord possibilities to only include valid chords.
    //
    // And reach harder for a chord that carries an altered note the reader
    // selected. At their own weights the secondary dominants came up rarely:
    // with sharp 1 selected, 5 exercises in 40 had a di in them at all.
    const carriesSelected = (chord: Chord) =>
      (chord.sharpScaleDegree !== undefined && sharpScaleDegrees.has(chord.sharpScaleDegree)) ||
      (chord.flatScaleDegree !== undefined && flatScaleDegrees.has(chord.flatScaleDegree));
    filteredChords = filteredChords.map((chord) => {
      return {
        ...chord,
        nextChordPossibilities: chord.nextChordPossibilities.filter((next) =>
          filteredChords.some((c) => c.name === next.name)
        ),
        baseMultiplier: carriesSelected(chord)
          ? (chord.baseMultiplier ?? 1) * CHROMATIC_WEIGHT
          : chord.baseMultiplier,
      };
    });

    // console.log("✅ Chord processing complete");

    var clef = params.clef;
    var keyRendered = params.key;
    // A number (older callers, the scripts) or a policy (the page) - one rule either way.
    // Exact skips that no selected rhythm can land: the line is stepwise, and
    // is refused if steps cannot join the notes - it used to sing one pitch.
    const askedSkips = toSkipPolicy(params.maxSkip);
    var maxSkip = landablePolicy(askedSkips, params.rhythms ?? []);
    if (
      maxSkip !== askedSkips &&
      !degreesConnected([...(params.scaleDegrees as Set<number>)].map((d) => d + 1), maxSkip)
    ) {
      throw new SettingsError(NO_LANDING_MESSAGE);
    }
    // Sung lines step through sixteenths: a 3rd at most onto or off one.
    const shortCaps: ShortCaps =
      params.beatFlow === true ? { ...shortCapsFrom(params), aroundSixteenth: 2 } : shortCapsFrom(params);
    var level = params.level;
    var timeSig = params.timeSig;
    var bpm = params.bpm;
    var measures = params.measures;

    // console.log("🔍 Extracted parameters:", {
    //   clef,
    //   keyRendered,
    //   maxSkip,
    //   level,
    //   timeSig,
    //   bpm,
    //   measures,
    // });

    var partsObject = params.partsObject;

    // add selected range to partsObject
    // console.log("🔍 Setting range for Unison part:", {
    //   min: params.range.min,
    //   max: params.range.max + 1,
    // });

    partsObject.parts.Unison.selectedRange = [
      params.range.min,
      params.range.max + 1,
    ];

    // Initialize variables
    var numOfNotes = 40;
    // console.log("🔍 Creating note list for key:", keyRendered[0]);
    var noteList = createNoteList(keyRendered[0], numOfNotes);
    // console.log("📝 Note list created, length:", noteList.length);
    // console.log(
    //   "📝 First 10 notes:",
    //   noteList.slice(0, 10).map((n) => ({
    //     name: n.name,
    //     degree: n.degree,
    //     pitchValue: n.pitchValue,
    //   }))
    // );

    // console.log("🔍 Finding unison note range...");
    const minIndex = noteList.findIndex(
      (note) => note.name === baseNoteArray[params.range.min]
    );
    const maxIndex = noteList.findIndex(
      (note) => note.name === baseNoteArray[params.range.max + 1]
    );

    // console.log("📊 Range indices:", {
    //   minIndex,
    //   maxIndex,
    //   minNote: baseNoteArray[params.range.min],
    //   maxNote: baseNoteArray[params.range.max + 1],
    // });

    if (minIndex === -1) {
      throw new Error(`Invalid range min: ${params.range.min}`);
    }
    if (maxIndex === -1) {
      throw new Error(`Invalid range max: ${params.range.max}`);
    }

    const unisonNoteList = noteList.slice(minIndex, maxIndex);
    // console.log("📝 Unison note list created, length:", unisonNoteList.length);
    // console.log(
    //   "📝 Unison notes:",
    //   unisonNoteList.map((n) => ({
    //     name: n.name,
    //     degree: n.degree,
    //     pitchValue: n.pitchValue,
    //   }))
    // );

    // console.log("🔍 Generating rhythm combination...");
    // console.log("📊 Rhythm generation params:", {
    //   rhythms: params.rhythms.length,
    //   targetSum: timeSig.tsPerMeasure * measures,
    //   tsPerMeasure: timeSig.tsPerMeasure,
    // });

    // Use the new rhythm generation library
    const numCadences = Math.ceil(params.measures / 4);
    const selectedCadences: Cadence[] = Array(numCadences).fill({
      type: "V-I",
    });

    /**
     * One rhythm and one line over it. Exact skips mode puts its rests only
     * at breaths and sings no more than four eighths in a row
     * (unison-phrasing.ts restsToBreaths, capEighthRuns); Max skip mode draws
     * exactly what it always did.
     */
    const drawRhythm = (): RhythmWithPattern[] => {
      let rhythm: RhythmWithPattern[];
      try {
        rhythm = generateRandomRhythm(
          params.timeSig,
          params.measures,
          params.rhythms,
          selectedCadences,
          true, // <-- This is the new flag to disable the filter
          params.allowTiesAcrossBarline === true,
          // restBias: whole, half and quarter rests turned down in a line (a
          // course step's notes, 3 December 2026: a rest was one figure of two
          // at band step 3 and a third of the music). Figures with a rest in
          // them (eighth rest and eighth) are taught and stay. Only when
          // asked, so no other draw moves.
          // rhythmBias: any figure turned up or down by name (TMEA, 4 December
          // 2026: eighth rest and eighth down, dotted figures up). restBias
          // wins for the rests it covers.
          // tieBias: with ties on, a note that would run over the barline (and
          // be written tied) is that many times likelier; left to chance it
          // came once in seven TMEA exercises.
          typeof params.restBias === "number" || params.rhythmBias || typeof params.tieBias === "number" || params.beatFlow === true
            ? {
                // beatFlow: each figure weighed by the beats before it, as sung
                // lines move (rhythm-generation.ts flowWeight, 10 December 2026).
                ...(params.beatFlow === true ? { beatFlow: true } : {}),
                // rhythmBias wins: the page works the course's restBias, a
                // step's new figure and the reader's own choice into it
                // (line-proportions.ts); restBias alone is the worksheets' and
                // scripts' older form.
                weightBias: {
                  ...(typeof params.restBias === "number"
                    ? Object.fromEntries((params.rhythms as Rhythm[]).filter((r) => r.rest === true).map((r) => [r.name, params.restBias]))
                    : {}),
                  ...((params.rhythmBias as Record<string, number> | undefined) ?? {}),
                },
                ...(typeof params.tieBias === "number" && params.allowTiesAcrossBarline === true
                  ? {
                      positionWeight: (r: Rhythm, pos: number) =>
                        r.totalValue > timeSig.tsPerMeasure - pos ? (params.tieBias as number) : 1,
                    }
                  : {}),
              }
            : undefined
        );
      } catch (err) {
        if (err instanceof SettingsError) throw err;
        const base = err instanceof Error ? err.message : "Rhythm generation failed.";
        throw new Error(withTiesHint(base, params.allowTiesAcrossBarline === true));
      }
      // TMEA: the first bar is all beat notes (first-bar.ts).
      if (params.firstBarBeats === true) rhythm = beatsFirstBar(rhythm, timeSig.tsPerMeasure, resolveMeter(params.timeSig).kind === "compound");
      if (maxSkip.kind !== "custom") return rhythm;
      const breathed = restsToBreaths(rhythm, {
        tsPerMeasure: timeSig.tsPerMeasure,
        measures: params.measures,
        selected: params.rhythms ?? [],
      });
      return capEighthRuns(breathed, { selected: params.rhythms ?? [] });
    };
    /**
     * Harmony first (unison-progressions.ts) when asked for: a progression,
     * repeated, and the line written against it; with chromatic notes, a
     * diatonic phrase and then a chromatic one.
     * Returns the walk's [chords, notes] plus the progression's bars. Where no
     * progression fits, or no line over this rhythm does, the older walk
     * writes it.
     */
    const useProgressions = params.progressions === true;
    const writeLine = (rhythm: RhythmWithPattern[], melody?: MelodyPlan): any[] | null => {
        const line = writeProgressionLine({
          noteList: unisonNoteList,
          scaleDegrees: Array.from(params.scaleDegrees as Set<number>),
          chords: filteredChords,
          rhythm,
          barUnits: timeSig.tsPerMeasure,
          beatUnits: beatUnitOf(params.selectedTimeSignature ?? timeSig.name),
          measures: Number(measures),
          minor: String(keyRendered).trim().endsWith("m"),
          policy: maxSkip,
          shortCaps,
          sharps: [...sharpScaleDegrees],
          flats: [...flatScaleDegrees],
          ...(typeof params.alteredMax === "number" ? { alteredMax: params.alteredMax } : {}),
          ...(melody
            ? {
                melody,
                intervalWeights: Array.isArray(params.intervalWeights) ? (params.intervalWeights as number[]) : null,
                centerPull: typeof params.centerPull === "number" ? params.centerPull : 0,
              }
            : {}),
        });
        // A line that only steps has chords to lean on, not chords to play.
        return line ? [line.chordProgression, line.notes, useProgressions ? line.harmony : undefined] : null;
    };
    /**
     * A rhythm and a line over it. Over progressions a rhythm that will not
     * take a line (a chromatic note with nowhere to resolve, say) is drawn
     * again, PROGRESSION_RHYTHMS times, before the older walk writes it.
     */
    /**
     * `phrasing`: the line is written as a tune (unison-melody.ts), its
     * rhythm brought back where the plan brings a bar back. Where no such
     * line fits, the exercise is written as it always was.
     */
    const phrasing = phrasingFrom(params.phrasing);
    const chromatic = sharpScaleDegrees.size + flatScaleDegrees.size > 0;
    const drawOnce = (): { rhythm: RhythmWithPattern[]; line: any[] } => {
      if (phrasing && (useProgressions || !chromatic)) {
        for (let a = 0; a < PROGRESSION_RHYTHMS; a++) {
          let planned = echoRhythm(
            drawRhythm(),
            planMelody(Number(measures), phrasing),
            timeSig.tsPerMeasure,
            beatUnitOf(params.selectedTimeSignature ?? timeSig.name),
          );
          // Exact skips: a returning bar may not run the eighths on past four.
          if (maxSkip.kind === "custom") {
            const capped = capEighthRuns(planned.rhythm, { selected: params.rhythms ?? [] });
            planned = { rhythm: capped, plan: trueEchoes(planned.plan, capped, timeSig.tsPerMeasure) };
          }
          const line = writeLine(planned.rhythm, planned.plan);
          if (line) return { rhythm: planned.rhythm, line };
        }
      }
      if (useProgressions) {
        for (let a = 0; a < PROGRESSION_RHYTHMS; a++) {
          const rhythm = drawRhythm();
          const line = writeLine(rhythm);
          if (line) return { rhythm, line };
        }
      }
      const rhythm = drawRhythm();
      return { rhythm, line: walkLine(rhythm) };
    };
    /**
     * One pitch all through is no exercise (9 November 2026: do and mi in a
     * soprano's, alto's, tenor's or bass's range came out one note for all 8
     * bars about a time in four, a do more than a skip from any mi repeated
     * once started on). Drawn again, rhythm and line, up to ONE_PITCH_DRAWS
     * times while the notes chosen give more than one pitch; the last is kept.
     */
    const selectedPitches = new Set(unisonNoteList.filter((n) => (params.scaleDegrees as Set<number>).has(n.degree)).map((n) => n.pitchValue));
    const drawBoth = (): { rhythm: RhythmWithPattern[]; line: any[] } => {
      let got = drawOnce();
      for (let t = 1; t < ONE_PITCH_DRAWS && selectedPitches.size > 1; t++) {
        const sung = (got.line[1] as Note[]).filter((_, k) => !got.rhythm[k]?.rest).map((n) => n.pitchValue);
        if (new Set(sung).size > 1) break;
        got = drawOnce();
      }
      return got;
    };
    const walkLine = (rhythm: RhythmWithPattern[]) =>
      generateChordProgression(
        timeSig,
        measures,
        unisonNoteList,
        maxSkip,
        rhythm.map((r) => r.totalValue),
        filteredChords,
        Array.from(params.scaleDegrees),
        shortCaps,
        rhythm,
        params.accidentalsFollowStep,
        {
          sharps: sharpScaleDegrees,
          flats: flatScaleDegrees,
          ...(typeof params.alteredMax === "number" ? { max: params.alteredMax } : {}),
        },
        params.restHoldsLine === true,
        params.endOnDo === true,
        typeof params.centerPull === "number" ? params.centerPull : 0,
        Array.isArray(params.intervalWeights) ? (params.intervalWeights as number[]) : null,
        params.endByStep === true
      );

    // With exact skips listed, a line that sang none of them is drawn again
    // (rhythm and all), up to SKIP_DRAWS times, while the range and rhythm
    // allow one: a Do-Mi-Sol exercise without a do-mi or a mi-sol in it
    // drills nothing the level adds. The first line is kept if none does, and
    // a draw that fails after a good one is not an error - this never fails an
    // exercise the single draw would have written.
    const guaranteeSkip = maxSkip.kind === "custom" && maxSkip.moves.length > 0;
    const skipNotes = unisonNoteList
      .filter((n) => (params.scaleDegrees as Set<number>).has(n.degree))
      .map((n) => ({ pitchValue: n.pitchValue, degree: n.degree }));
    let drawn: { rhythm: RhythmWithPattern[]; line: any[] } | null = null;
    for (let draw = 0; draw < (guaranteeSkip ? SKIP_DRAWS : 1); draw++) {
      let rhythm: RhythmWithPattern[];
      let line: any[];
      try {
        ({ rhythm, line } = drawBoth());
      } catch (err) {
        if (!drawn) throw err;
        break;
      }
      if (!drawn) drawn = { rhythm, line };
      if (!guaranteeSkip) break;
      const sung = (line[1] as Note[]).filter((_, k) => !rhythm[k]?.rest).map((n) => n.pitchValue);
      if (skipCount(sung) > 0) {
        drawn = { rhythm, line };
        break;
      }
      if (!skipReachable(skipNotes, rhythm, (k) => figureCap(k, rhythm as any, shortCaps), maxSkip)) break;
    }
    const randRhythmObjects = drawn!.rhythm;
    const randNoteLengths = randRhythmObjects.map((r) => r.totalValue);

    let [renderedChordProgression, bassGenNoteArray, harmony] = drawn!.line;

    // console.log("✅ Chord progression generated:", {
    //   progressionLength: renderedChordProgression?.length || 0,
    //   bassArrayLength: bassGenNoteArray?.length || 0,
    // });

    if (!renderedChordProgression || renderedChordProgression.length === 0) {
      throw new Error("Failed to generate chord progression");
    }

    if (!bassGenNoteArray || bassGenNoteArray.length === 0) {
      throw new Error("Failed to generate bass notes");
    }

    // make an array of 0's of length of the number of parts
    var arrToCheck = Array.from(
      Array(Object.keys(partsObject.parts).length).keys()
    );
    var partIndexArray: number[] = [];
    var legalVoiceLeading = true;

    let totalLoopFails = 0;
    const maxTotalLoopFails = 100;
    const maxSinglePartFails = 20;
    const maxAllPartsFails = 20;

    // console.log("🔍 Starting voice generation loop...");

    // Reset chordNoteObjects and initialize completeNoteObject
    for (const partName in partsObject.parts) {
      partsObject.parts[partName].chordNoteObject = [];
      partsObject.parts[partName].completeNoteObject = [];
    }

    while (totalLoopFails < maxTotalLoopFails) {
      // console.log(
      //   `🔄 Voice generation attempt ${totalLoopFails + 1}/${maxTotalLoopFails}`
      // );
      let allPartsFails = 0;
      let noteIndex = 0;

      while (
        partsObject.parts[Object.keys(partsObject.parts)[0]].chordNoteObject
          .length < renderedChordProgression.length
      ) {
        // console.log(
        //   `📝 Generating note ${noteIndex + 1}/${
        //     renderedChordProgression.length
        //   }`
        // );
        let chordProgressionIndex = noteIndex;

        if (
          shouldTieEighthNotes(
            noteIndex,
            shortCaps,
            randRhythmObjects
          )
        ) {
          // console.log(`📝 Eighth note hold for note ${noteIndex}, copying previous note.`);
          for (
            let partNum = 0;
            partNum < Object.keys(partsObject.parts).length;
            partNum++
          ) {
            let partName = Object.keys(partsObject.parts)[partNum];
            const prevNoteObject =
              partsObject.parts[partName].chordNoteObject[noteIndex - 1];

            const newNoteObject = {
              ...prevNoteObject,
              noteLength: randRhythmObjects[noteIndex].totalValue,
              rhythm: randRhythmObjects[noteIndex],
              isPatternStart: Boolean(
                randRhythmObjects[noteIndex]?.isPatternStart
              ),
              isPatternEnd: Boolean(randRhythmObjects[noteIndex]?.isPatternEnd),
              patternIndex: randRhythmObjects[noteIndex]?.patternIndex ?? null,
            };
            partsObject.parts[partName].chordNoteObject.push(newNoteObject);
          }
          noteIndex++;
          continue;
        }

        let partIndexArray = Array.from(
          Array(Object.keys(partsObject.parts).length).keys()
        );
        let bassPartObjectIndex = Object.keys(partsObject.parts).findIndex(
          (part) => partsObject.parts[part].order === 0
        );
        let bassRandIndex = partIndexArray.indexOf(bassPartObjectIndex);
        partIndexArray.splice(bassRandIndex, 1);

        for (let i = partIndexArray.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [partIndexArray[i], partIndexArray[j]] = [
            partIndexArray[j],
            partIndexArray[i],
          ];
        }
        partIndexArray.unshift(bassRandIndex);

        // Create a copy of the triad
        const currentChord = getChordByName(
          renderedChordProgression[chordProgressionIndex].chord.name
        );
        let chordTriadCopy = currentChord ? [...currentChord.triadNotes] : [];

        // If we need to refill the triad notes
        if (chordTriadCopy.length === 0) {
          const chord = getChordByName(
            renderedChordProgression[chordProgressionIndex].chord.name
          );
          chordTriadCopy = chord ? [...chord.triadNotes] : [];
        }

        // take the bass degree out of chordTriadCopy
        let baseChordDegree = bassGenNoteArray[noteIndex].degree;
        chordTriadCopy.splice(chordTriadCopy.indexOf(baseChordDegree), 1);

        let chordObjectsToAdd = [];
        let noteArrayToCheck = Array(
          Object.keys(partsObject.parts).length
        ).fill(0);

        let singlePartFails = 0;
        let success = true; // Track success of this iteration

        for (let i = 0; i < partIndexArray.length; i++) {
          if (chordTriadCopy.length === 0) {
            chordTriadCopy = [
              ...(getChordByName(
                renderedChordProgression[chordProgressionIndex].chord.name
              )?.triadNotes || []),
            ];
          }

          let genChordParams = {
            key: keyRendered,
            timeSig: timeSig,
            maxSkip: maxSkip,
            tonic: keyRendered[0],
            noteIndex: noteIndex,
            baseNoteArray: baseNoteArray,
            bassGenNoteArray: bassGenNoteArray,
            chordTriadCopy: chordTriadCopy,
            otherPartNotes: chordObjectsToAdd,
            noteList: noteList,
            partObject: partsObject,
            partIndexArray: partIndexArray,
            randPartIndex: partIndexArray[i],
            partName: Object.keys(partsObject.parts)[partIndexArray[i]],
            renderedChordProgression: renderedChordProgression,
            chords: filteredChords,
            randRhythmObjects: randRhythmObjects,
            sharpScaleDegrees: sharpScaleDegrees,
            flatScaleDegrees: flatScaleDegrees,
          };

          let chordObjectToAdd: any = {};
          singlePartFails = 0;
          while (singlePartFails < maxSinglePartFails) {
            chordObjectToAdd = generateChord(genChordParams);
            if (Object.keys(chordObjectToAdd).length === 0) {
              singlePartFails++;
            } else {
              break;
            }
          }

          if (singlePartFails >= maxSinglePartFails) {
            // console.log(
            //   `❌ Failed to generate chord for part ${i} after ${maxSinglePartFails} attempts`
            // );
            allPartsFails++;
            success = false;
            break;
          }

          // Add to array
          chordObjectsToAdd.push(chordObjectToAdd);

          let randPartIndex =
            partsObject.parts[Object.keys(partsObject.parts)[partIndexArray[i]]]
              .order;
          noteArrayToCheck[randPartIndex] = chordObjectToAdd.pitchValue;
        }

        if (!success || !checkForIllegalVoiceLeading(noteArrayToCheck)) {
          // If there are errors, retry for the same chord
          // console.log(`❌ Voice leading check failed for note ${noteIndex}`);
          allPartsFails++;
          if (allPartsFails >= maxAllPartsFails) {
            totalLoopFails++;
            break;
          }
          continue;
        }

        // Add to the complete note object
        for (let partNum = 0; partNum < partIndexArray.length; partNum++) {
          let partName = Object.keys(partsObject.parts)[
            partIndexArray[partNum]
          ];
          if (!partsObject.parts[partName].chordNoteObject) {
            continue;
          }
          // Add rhythm information to the note object
          const noteObj = chordObjectsToAdd[partNum];
          noteObj.rhythm = randRhythmObjects[noteIndex];
          partsObject.parts[partName].chordNoteObject.push(noteObj);
        }

        // Move to the next note
        noteIndex++;
        allPartsFails = 0; // Reset part failures for the next note
      }

      // Check if the song is fully rendered
      if (
        partsObject.parts[Object.keys(partsObject.parts)[0]].chordNoteObject
          .length === renderedChordProgression.length
      ) {
        break;
      }
    }

    if (totalLoopFails >= maxTotalLoopFails) {
      throw new Error("Failed to generate valid voice leading");
    }

    // console.log("🔍 Processing complete note objects...");

    var prevNoteObj = {};
    var nextNoteObj = {};

    // create a new array in each part to contain complete notes
    for (
      var partIndex = 0;
      partIndex < Object.keys(partsObject.parts).length;
      partIndex++
    ) {
      // create linear index when starting each new part
      var noteLinearIndex = 1;

      // loop through the chordNoteObject
      for (
        var chordNoteIndex = 0;
        chordNoteIndex <
        partsObject.parts[Object.keys(partsObject.parts)[partIndex]]
          .chordNoteObject.length;
        chordNoteIndex++
      ) {
        const currentNote =
          partsObject.parts[Object.keys(partsObject.parts)[partIndex]]
            .chordNoteObject[chordNoteIndex];

        // add linear index to each chordNoteObject
        currentNote.noteLinearIndex = noteLinearIndex;

        // add the note to the completeNoteObject for each length of the note and add a noteLinearIndex
        for (var i = 0; i < currentNote.noteLength; i++) {
          var newNote = i === 0;
          // Check if this is a new pattern by comparing the rhythm's totalValue with singleNoteValue
          var newPattern =
            i === 0 &&
            currentNote.rhythm?.pattern &&
            currentNote.rhythm.totalValue >
              currentNote.rhythm.singleNoteValue &&
            currentNote.rhythm.isPatternStart;
          var endPattern =
            i === currentNote.noteLength - 1 &&
            currentNote.rhythm?.pattern &&
            currentNote.rhythm.isPatternEnd;

          partsObject.parts[
            Object.keys(partsObject.parts)[partIndex]
          ].completeNoteObject.push({
            name: currentNote.name,
            noteLength: currentNote.noteLength,
            noteLinearIndex: noteLinearIndex,
            newNote: newNote,
            newPattern: newPattern,
            endPattern: endPattern,
            isPatternNote: currentNote.rhythm?.isPatternNote || false,
            patternIndex: currentNote.rhythm?.patternIndex || null,
          });
          noteLinearIndex++;
        }
      }
    }

    // console.log("🔍 Filtering accidentals...");

    function filterAccidentals(params: any) {
      const tsPerMeasure = params.tsPerMeasure;
      let partsObject = params.partsObject;
      let tsCounter = 0;
      const key = params.key;

      // loop through the parts object
      Object.keys(partsObject.parts).forEach((partName) => {
        // loop through the completeNoteObject
        for (
          var i = 0;
          i < partsObject.parts[partName].completeNoteObject.length;
          i++
        ) {
          tsCounter +=
            partsObject.parts[partName].completeNoteObject[0].noteLength;

          // check if there is an accidental
          var accidental =
            partsObject.parts[partName].completeNoteObject[i].name.match(
              /[_^=]/g
            );
          if (
            partsObject.parts[partName].completeNoteObject[i].name.match(
              /[_^=]/g
            )
          ) {
            var noteNameWithAccidental =
              partsObject.parts[partName].completeNoteObject[i].name;
            noteNameWithAccidental = noteNameWithAccidental.replace(
              /[_^=]/gi,
              ""
            );
            var accidentalType = partsObject.parts[partName].completeNoteObject[
              i
            ].name
              .match(/[_^=]/g)
              .join("");
          } else {
            // if (
            //   partsObject.parts[partName].completeNoteObject[i].name ===
            //   noteNameWithAccidental
            // ) {
            //   console.log("found accidental");
            // }
          }
          if (tsCounter % tsPerMeasure === 0) {
            accidental = null;
            accidentalType = null;
            noteNameWithAccidental = "";
          }
        }
      });
    }

    // Any selected chromatic note the chords did not produce goes in as a
    // chromatic passing or neighbour tone. Before the accidental clean-up, so
    // it is spelled like every other altered note.
    // Over a progression the first phrase stays diatonic: what it lacks goes
    // after bar 4, among the chromatic phrases.
    for (const part of Object.keys(partsObject.parts)) {
      const notesOfPart = partsObject.parts[part].chordNoteObject;
      let from = 0;
      if (harmony && harmony.length > 4) {
        let pos = 0;
        while (from < notesOfPart.length && pos < 4 * timeSig.tsPerMeasure) pos += notesOfPart[from++].noteLength;
      }
      placeMissingChromatics(notesOfPart, {
        sharps: sharpScaleDegrees,
        flats: flatScaleDegrees,
        key: keyRendered,
        noteList,
        from,
        range: params.range,
      });
    }

    filterAccidentals({
      tsPerMeasure: timeSig.tsPerMeasure,
      partsObject: partsObject,
      key: keyRendered,
    });

    // console.log("🔍 Creating concatenated string...");

    // Remove the redundant loop and directly use createConcatString
    // Both annotations are written in whatever the buttons say, and stripped
    // when the score is drawn - that is what lets either be switched on without
    // regenerating. Rhythm syllables used to be written only for the one-line
    // rhythm staff, which left nothing for a pitched exercise to switch ON: a
    // practice run asking for them on its repeats got silence.
    // Dynamics are drawn last, and only when asked for: with none, nothing is
    // drawn and the random sequence - and the exercise - is what it always was.
    const score: UnisonScore = withDynamics(
      {
        staff: "pitched",
        partsObject: partsObject as PartsObject,
        timeSig,
        key: keyRendered,
        clef,
        ...(harmony ? { harmony } : {}),
      },
      dynamicsSetFrom(params.dynamics)
    );
    const renderedString = assembleUnisonAbc(score, params);

    // Save the concatenated string back to each part
    Object.keys(partsObject.parts).forEach((part) => {
      let partString = "";
      const singlePartObject = partsObject.parts[part];
      let tsCount = 0;
      let measureString = "";

      singlePartObject.chordNoteObject.forEach(
        (note: ChordNoteObject, index: number) => {
          if (tsCount === 0) {
            measureString = "";
          }

          measureString += `${note.name}${note.noteLength}`;

          const isEndOfMeasure =
            tsCount + note.noteLength >= timeSig.tsPerMeasure;
          const isLastNote =
            index === singlePartObject.chordNoteObject.length - 1;
          const nextNote = singlePartObject.chordNoteObject[index + 1];

          const shouldAddSpace =
            isEndOfMeasure ||
            isLastNote ||
            (note.isPatternEnd && nextNote?.isPatternStart) ||
            !note.rhythm?.pattern;

          if (shouldAddSpace) {
            measureString += " ";
          }

          tsCount += note.noteLength;

          if (tsCount >= timeSig.tsPerMeasure) {
            partString += measureString + "|";
            tsCount = 0;
          }
        }
      );

      partsObject.parts[part].concatNoteString = partString;
    });

    // console.log(
    //   "📝 Final string preview:",
    //   renderedString.substring(0, 200) + "..."
    // );
    // console.log("📊 Parts object summary:", {
    //   parts: Object.keys(partsObject.parts),
    //   chordNoteObjects: Object.keys(partsObject.parts).map(
    //     (p) => partsObject.parts[p].chordNoteObject?.length || 0
    //   ),
    // });

    // console.log("=== UNISON SIGHT READING GENERATION COMPLETE ===");

    return [renderedString, renderedChordProgression, score];
  } catch (error) {
    // Returning a null pair here used to read as success at the API boundary
    // (it is still an array), so every failure surfaced as a blank score with
    // no message. Rethrow and let the route report it.
    throw error;
  }
}
