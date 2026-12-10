import { rhythms as rhythmCatalogue } from "../resources/rhythms";
import { generateCompoundRhythm } from "./compound-rhythm";
import { beatUnitOf, resolveMeter } from "./meter";
import type {
  Rhythm,
  RhythmWithPattern,
  TimeSignature,
  Cadence,
} from "./types";

/**
 * Length in 32nd-note units of one element of a rhythm's `abcValue`.
 * Rest elements are written with a leading "z" (e.g. eighthRestEighth is
 * ["z4", "4"]), so a bare parseInt would yield NaN and silently corrupt every
 * running total downstream.
 */
function abcDuration(abcVal: string): number {
  return parseInt(String(abcVal).replace(/^[a-z]+/i, ""), 10);
}

/** True when an `abcValue` element is a rest. */
function isRestValue(abcVal: string): boolean {
  return String(abcVal).startsWith("z");
}

/**
 * Generates a random rhythm array, ensuring the longest single rhythm ends each 4-measure block.
 * Filters rhythms to:
 * - Exclude notes < quarter note (totalValue < 8).
 * - Exclude notes > measure length (totalValue > timeSig.tsPerMeasure).
 * - Exclude patterns containing notes < quarter note.
 * @param timeSig - Use TimeSignature type here
 * @param measures - Total number of measures.
 * @param availableRhythms - Array of ALL allowed rhythm objects.
 * @param selectedCadences - Array of planned Cadence objects.
 * @returns Array of rhythm objects with pattern and cadence information.
 * @throws Error if requirements can't be met.
 */
export type RhythmOptions = {
  /**
   * Bias the surface toward slower notes.
   *
   * Choral wants this; a unison rhythm drill does not - there the fast figures
   * are the exercise, and the reader ticked them deliberately.
   *
   * Weights alone cannot express this. Every figure that fills one beat
   * competes at the same moment - quarter (10), two eighths (8), four
   * sixteenths (6), dotted-eighth-sixteenth (6) - so a sixteenth figure won
   * roughly a third of every beat in the piece. Measured on a 48-measure UIL 5
   * exercise: a sixteenth figure every 1.4 measures, where the level wants
   * something nearer one every 36.
   */
  favorLongerNotes?: boolean;
  /**
   * Per-rhythm multipliers, by rhythm name. 1 leaves a rhythm alone.
   *
   * Applied on top of the speed damping, so the defaults stay sensible and this
   * only expresses "I want more of this one" or "less of that one" - which is a
   * judgement about the exercise, not something the generator can guess.
   */
  weightBias?: Record<string, number>;
  /**
   * A multiplier by where in the bar a figure would start (in 32nds from the
   * downbeat): how a writer asks for a bar's shape - a half on the downbeat,
   * say - without a template. 1 leaves it alone; see barShapeWeight in
   * two-part-treble.ts.
   */
  positionWeight?: (rhythm: Rhythm, measurePosition: number) => number;
  /**
   * False: an inner phrase's breath is never a rest, only the pickup note -
   * a level that says to avoid rests (UIL Level 1). Rests are otherwise
   * drawn for the breath even when none are selected; see interiorCadenceFigure.
   */
  breathRests?: boolean;
  /**
   * Weigh each figure by the beats before it, as sung melodies go (see
   * flowWeight below; 10 December 2026). Off unless asked, so every other
   * writer's draws stay as they were.
   */
  beatFlow?: boolean;
};

/**
 * How a sung line moves beat to beat, measured on the twelve past TMEA Area
 * melodies and Blaine's eight reference pieces (notes/reference-pieces):
 * - after a dotted eighth and sixteenth comes a beat note, a quarter or longer
 *   (6 of 6; a free Unison line had it 61% of the time);
 * - an off-beat entry after an eighth rest follows an easy beat, a note held
 *   through it (Blaine: "8th rest is fine when it's preceded by something easier");
 * - busy beats (eighths, sixteenths, an eighth rest) come one at a time: runs
 *   of three or more are about 3% of their runs, 14% of a free Unison line's.
 * Soft weights, never bans: a small selection must still fill its bars.
 */
const FLOW = {
  /** Anything but a beat note after a figure that ends on a sixteenth. */
  afterSixteenth: 0.05,
  /** An eighth rest and eighth after a beat that was not an easy one. */
  restEntryAfterBusy: 0.08,
  /** A busy beat right after an eighth rest and eighth. */
  busyAfterRestEntry: 0.3,
  /** A busy beat right after the eighth of a dotted quarter and eighth. */
  busyAfterHeldEighth: 0.5,
  /** A busy beat after two busy beats, and after three or more. */
  busyRunOf2: 0.15,
  busyRunOf3: 0.03,
  /**
   * The other side: a busy figure where it reads well (after an easy beat,
   * no busy beat before it) is that much likelier, and an eighth rest entry
   * more again, so each figure still comes about as often as before, only in
   * better places (scripts/check-proportions.ts FLOW_ONLY=1).
   */
  busyAfterEasy: 1.5,
  /** A sixteenth figure: it needs a beat note after it, so fewer places take one. */
  sixteenthAfterEasy: 3.2,
  restEntryAfterEasy: 2.5,
} as const;

type BeatKind = "beat" | "held" | "rest" | "busy" | "restEntry" | "heldEntry";

/** What a beat is, from the notes that start in it (offset, length, rest), in 32nds. */
function beatKind(onsets: { at: number; len: number; rest: boolean }[], beatUnit: number): BeatKind {
  if (onsets.length === 0) return "held";
  const first = onsets[0];
  if (first.at !== 0) return "heldEntry";
  if (first.rest) return onsets.length === 1 && first.len >= beatUnit ? "rest" : "restEntry";
  return onsets.length === 1 && first.len >= beatUnit ? "beat" : "busy";
}

const isBusy = (k: BeatKind) => k === "busy" || k === "restEntry";

/** A figure's first beat, as beatKind sees it. */
function firstBeatOf(r: Rhythm, beatUnit: number): BeatKind {
  const onsets: { at: number; len: number; rest: boolean }[] = [];
  let at = 0;
  for (const v of r.abcValue) {
    if (at >= beatUnit) break;
    onsets.push({ at, len: abcDuration(v), rest: isRestValue(v) });
    at += abcDuration(v);
  }
  return beatKind(onsets, beatUnit);
}

/**
 * The flow weight for figure `r` starting at `currentBeat`, after `placed`
 * (the notes so far, in order). 1 off a beat boundary.
 */
function flowWeight(r: Rhythm, placed: readonly { totalValue: number; rest?: boolean }[], currentBeat: number, beatUnit: number): number {
  if (currentBeat % beatUnit !== 0 || placed.length === 0) return 1;
  // The last four beats, read back from the notes placed.
  const kinds: BeatKind[] = [];
  const onsetsByBeat = new Map<number, { at: number; len: number; rest: boolean }[]>();
  const firstBeat = currentBeat / beatUnit - 4;
  let pos = currentBeat;
  for (let i = placed.length - 1; i >= 0 && pos > firstBeat * beatUnit; i--) {
    pos -= placed[i].totalValue;
    const b = Math.floor(pos / beatUnit);
    if (!onsetsByBeat.has(b)) onsetsByBeat.set(b, []);
    onsetsByBeat.get(b)!.unshift({ at: pos - b * beatUnit, len: placed[i].totalValue, rest: placed[i].rest === true });
  }
  for (let b = currentBeat / beatUnit - 1; b >= Math.max(0, firstBeat); b--) kinds.push(beatKind(onsetsByBeat.get(b) ?? [], beatUnit));
  const prev = kinds[0];
  let run = 0;
  while (run < kinds.length && isBusy(kinds[run])) run++;

  const next = firstBeatOf(r, beatUnit);
  let w = 1;
  const last = placed[placed.length - 1];
  if (!last.rest && last.totalValue <= beatUnit / 4 && next !== "beat") w *= FLOW.afterSixteenth;
  const easy = prev === "beat" || prev === "held";
  if (next === "restEntry") w *= easy ? FLOW.restEntryAfterEasy : FLOW.restEntryAfterBusy;
  if (isBusy(next) && easy && run === 0) {
    w *= r.abcValue.some((v) => !isRestValue(v) && abcDuration(v) <= beatUnit / 4) ? FLOW.sixteenthAfterEasy : FLOW.busyAfterEasy;
  }
  if (isBusy(next)) {
    if (prev === "restEntry") w *= FLOW.busyAfterRestEntry;
    else if (prev === "heldEntry") w *= FLOW.busyAfterHeldEighth;
    if (run >= 3) w *= FLOW.busyRunOf3;
    else if (run === 2) w *= FLOW.busyRunOf2;
  }
  return w;
}


/** The shortest note inside a figure, in 32nd units. */
function shortestNoteIn(rhythm: Rhythm): number {
  const values = rhythm.abcValue
    .map((v) => abcDuration(v))
    .filter((v) => v > 0);
  return values.length ? Math.min(...values) : rhythm.totalValue;
}

/**
 * How much to damp a figure for its speed. A quarter note or slower is
 * unchanged; eighths are uncommon; sixteenths are an event.
 */
function speedFactorFor(rhythm: Rhythm): number {
  const shortest = shortestNoteIn(rhythm);
  if (shortest >= 8) return 1;
  if (shortest >= 4) return 0.15;
  return 0.006;
}

export function generateRandomRhythm(
  timeSig: TimeSignature,
  measures: number,
  availableRhythms: Rhythm[],
  selectedCadences: Cadence[],
  disableRhythmFilter: boolean = false,
  allowTiesAcrossBarline: boolean = false,
  options: RhythmOptions = {}
): RhythmWithPattern[] {
  // Compound meter fills beat by beat with its own vocabulary. Branch before
  // anything else - above all before any Math.random draw - so simple meter's
  // sequence of draws, and so its output, cannot move.
  const meter = resolveMeter(timeSig);
  if (meter.kind === "compound") {
    return generateCompoundRhythm(meter, measures, availableRhythms, selectedCadences, allowTiesAcrossBarline, options.weightBias);
  }

  // The vocabularies never mix: simple meter never writes a compound figure.
  let rhythms = availableRhythms.filter((r) => (r.meterKind ?? "simple") === "simple");

  if (!disableRhythmFilter) {
    // Filter rhythms:
    // - Exclude notes with totalValue < 8 (shorter than a quarter note)
    // - Exclude notes with totalValue > timeSig.tsPerMeasure (longer than a measure)
    // - Exclude patterns containing any note with value < 8
    // TODO: Add filter for dotted notes if needed
    rhythms = rhythms.filter((r) => {
      // Exclude if the total value is less than a quarter note
      if (r.totalValue < 8) {
        return false;
      }
      // Exclude if the total value is greater than the measure duration
      if (r.totalValue > timeSig.tsPerMeasure) {
        return false;
      }

      // If it's a pattern, check individual notes
      if (r.pattern) {
        // Check if any note within the pattern is < quarter note
        const containsShortNote = r.abcValue.some(
          (abcVal) => abcDuration(abcVal) < 8
        );
        if (containsShortNote) {
          return false; // Exclude patterns containing short notes
        }
      }
      // Keep non-pattern notes >= 8 AND <= measure length,
      // and patterns with all notes >= 8 AND total pattern length <= measure length
      return true;
    });
  }

  if (!rhythms.length) {
    throw new Error(
      "No rhythms available after filtering for quarter notes or longer (value >= 8 and <= measure length)."
    );
  }

  /**
   * May this rhythm run past the barline? Only a plain note can: a pattern is
   * a beamed group that has to stay inside one measure, and a rest that spans
   * a barline is just two rests, which reads worse than keeping it whole.
   */
  const canCrossBarline = (r: Rhythm) =>
    allowTiesAcrossBarline && !r.pattern && !r.rest;

  /** Durations that need a dot: dotted eighth, quarter and half, in 32nds. */
  const DOTTED_UNITS = new Set([6, 12, 24]);

  /**
   * A note split across a barline must land on two plainly written halves. A
   * dotted note either side of the tie reads as an addition rather than a
   * continuation - a whole note starting on beat 4 of 4/4 would come out
   * "quarter tied to dotted half" - so those crossings are refused and the
   * rhythm is placed somewhere it can be written cleanly instead.
   *
   * Notes never exceed one measure (filtered above), so a crossing splits in
   * exactly two.
   */
  const crossesCleanly = (r: Rhythm, measureRemaining: number) => {
    if (r.totalValue <= measureRemaining) return true; // does not cross
    return (
      !DOTTED_UNITS.has(measureRemaining) &&
      !DOTTED_UNITS.has(r.totalValue - measureRemaining)
    );
  };

  /**
   * Would placing this rhythm here leave a hole nothing can fill? If the
   * remainder of the measure is shorter than the shortest note available, the
   * measure can never be completed. With ties on there is no such thing: any
   * note can start in the gap and spill over the barline.
   */
  const leavesInsolubleGap = (r: Rhythm, measurePosition: number) => {
    if (r.pattern || r.rest || allowTiesAcrossBarline) return false;
    const newMeasurePos = measurePosition + r.totalValue;
    if (newMeasurePos <= 0 || newMeasurePos >= timeSig.tsPerMeasure) {
      return false;
    }
    const remainder = timeSig.tsPerMeasure - newMeasurePos;
    if (remainder <= 0) return false;
    const nonRestCandidates = rhythms.filter(
      (rr) => !rr.rest && !rr.pattern && rr.totalValue > 0
    );
    if (nonRestCandidates.length === 0) return false;
    const minNonRest = nonRestCandidates.reduce(
      (min, rr) => (rr.totalValue < min ? rr.totalValue : min),
      nonRestCandidates[0].totalValue
    );
    return remainder < minNonRest;
  };

  const result: RhythmWithPattern[] = [];
  const totalBeats = measures * timeSig.tsPerMeasure;
  let currentBeat = 0;
  let cadenceIndex = 0; // Track which cadence we are working towards
  const BEAT_UNIT = beatUnitOf(timeSig); // one beat in 32nds - a quarter in simple meter

  // --- Find Longest Single Rhythm (Needed for cadence points) ---
  // Rests are excluded: a cadence is an arrival, and a phrase cannot end on
  // silence. Without this the pick below - a `.find()`, so it takes whatever the
  // user ticked first - would happily choose a whole rest, and every cadence in
  // the exercise would be silent.
  //
  // It also failed silently rather than loudly. chord-generation only inspects
  // rhythms reachable through chordIndicesMap, which skips rests, so a rest
  // cadence note is never seen: isCadenceEnd goes unread, cadencePlanIndex never
  // advances, and every cadence constraint is quietly dropped.
  const singleRhythms = rhythms.filter(
    (r) => !r.pattern && !r.rest && r.totalValue > 0
  );
  const enforceCadence = singleRhythms.length > 0;
  /**
   * What an *interior* phrase ending gets, when it is shorter than the final
   * one. Every phrase used to end on the longest note available, which in an
   * 8-measure exercise means a whole note at bar 4 and another at bar 8 - a
   * quarter of the piece standing still. Measured: 2.00 whole notes per exercise
   * from cadences against 0.18 from everywhere else, so the cadences were the
   * whole of the complaint.
   */
  let interiorCadenceRhythm: Rhythm | null = null;

  /**
   * A phrase ending is a note plus a breath, not a note.
   *
   * The interior cadence was a half note, which in 4/4 lands it on beat 3 and
   * runs the arrival straight into the next phrase with nothing between them.
   * Measured over 200 eight-measure exercises: the m4 cadence was a half note
   * 100% of the time, a dotted half 0%, and something followed it as a rest in
   * only 22%. The cadence was structurally there and rhythmically invisible.
   *
   * The idiomatic figure fills the cadence measure: a note held for all but the
   * last beat, then that beat as a rest - or as a pickup note into the next
   * phrase, which is the same shape and is what happens when rests are off. So
   * the held note starts on beat 1, where an arrival belongs.
   *
   * Sized from the meter rather than named, so 4/4 gets a dotted half plus a
   * quarter and 3/4 gets a half plus a quarter. 2/4 is left alone: the figure
   * there would be a quarter and a quarter, which spends half the bar on the
   * breath.
   *
   * The held note still has to be one the user selected - a level that has not
   * taught the dotted half should not meet its first one at a cadence - so this
   * is null at UIL 1 and 2 and the half-note ending stands.
   */
  let interiorCadenceFigure: {
    held: Rhythm;
    breath: Rhythm | null;
    pickup: Rhythm | null;
  } | null = null;

  let longestSingleRhythm: Rhythm = {
    name: "",
    abcValue: [],
    meterValue: [],
    totalValue: 0,
    rest: false,
    oddsWeight: 0,
    maxRng: 0,
    pattern: false,
    symbol: "",
    weight: 0,
  };
  let longestDuration = 0;

  if (enforceCadence) {
    // Prefer whole (fills measure) > half (fills half-measure) > everything else.
    // Dotted notes feel rushed as phrase endings; whole and half notes are cleaner.
    const measureFill = singleRhythms.find(
      (r) => r.totalValue === timeSig.tsPerMeasure
    );
    const halfFill = singleRhythms.find(
      (r) => r.totalValue === timeSig.tsPerMeasure / 2
    );
    interiorCadenceRhythm = halfFill || measureFill || null;

    // The last beat of the cadence measure: a rest, or a pickup note into the
    // next phrase. Both are kept where both were selected and one is chosen per
    // cadence, because always resting made every interior phrase in the exercise
    // end identically - correct, and mechanical to sing four times over.
    const heldValue = timeSig.tsPerMeasure - BEAT_UNIT;
    if (heldValue >= 16) {
      const held = singleRhythms.find((r) => r.totalValue === heldValue);
      // The breath comes from the catalogue, not from what the user ticked.
      // A rest at the end of a phrase is punctuation, not material - it is how
      // the phrase is written, the same way the cadence note is - so it should
      // not disappear when someone turns rests off to stop them appearing
      // mid-phrase. That is precisely the setting that wants it most.
      const breath = options.breathRests === false ? null :
        rhythmCatalogue.find(
          (r) => !r.pattern && r.rest && r.totalValue === BEAT_UNIT
        ) ?? null;
      const pickup =
        rhythms.find((r) => !r.pattern && !r.rest && r.totalValue === BEAT_UNIT) ?? null;
      if (held && (breath || pickup)) {
        interiorCadenceFigure = { held, breath, pickup };
      }
    }
    longestSingleRhythm =
      measureFill ||
      halfFill ||
      singleRhythms.reduce(
        (longest, current) =>
          current.totalValue > longest.totalValue ? current : longest,
        singleRhythms[0]
      );
    longestDuration = longestSingleRhythm.totalValue;

    if (longestDuration > timeSig.tsPerMeasure * 4) {
    }
  } else {
  }
  // --- End Find Longest ---

  // --- Validation using totalValue ---
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

  const rhythmTotalValues = rhythms
    .map((r) => r.totalValue)
    .filter((v) => v > 0);
  if (!rhythmTotalValues.length) {
    throw new Error("Provided rhythms have no positive duration (totalValue).");
  }

  const beatGCD = rhythmTotalValues.reduce(
    (acc, val) => gcd(acc, val),
    rhythmTotalValues[0]
  );

  if (beatGCD === 0) {
    // Handle case where filtering removed all rhythms
    throw new Error(
      "No rhythms remaining after filtering (value >= 8, <= measure length, and no patterns with notes < 8). Cannot calculate GCD."
    );
  }

  if (timeSig.tsPerMeasure % beatGCD !== 0) {
  }
  // --- End Validation ---

  // Reserving a long note for the cadence is itself a choice that can dead-end:
  // it carves a tail off the block, and what is left may not tile even when the
  // whole block would. A block that fails this way is refilled once without the
  // reservation. Holds the start beat of the block that opted out.
  let cadenceOptOutAt = -1;

  const usedRhythms = new Set<string>();
  /**
   * How much *time* each rhythm has been given, in 32nd units - not how many
   * times it has been picked.
   *
   * The variety rule below damps a rhythm that has already been used a lot. When
   * that was counted in occurrences it systematically favoured long notes, for a
   * reason that has nothing to do with musical variety: filling a 4/4 measure
   * takes four quarter notes but only one whole note, so the quarter's counter
   * rose four times as fast for exactly the same amount of music. The quarter was
   * being punished for doing its job, and the whole note's effective weight ended
   * up higher than the quarter's despite being set lower.
   *
   * Measuring time instead makes a measure of quarters and a measure of whole
   * notes count the same.
   */
  const rhythmTimeUsed = new Map<string, number>();
  rhythms.forEach((r) => rhythmTimeUsed.set(r.name, 0));
  const measuresUsedBy = (name: string) =>
    (rhythmTimeUsed.get(name) ?? 0) / timeSig.tsPerMeasure;

  /**
   * A note that fills a whole measure is a place where the music stops moving.
   * That is what you want at the end of a phrase, where it reads as arrival, and
   * not in the middle of one, where it just reads as empty.
   *
   * Phrases here are the four-measure blocks the cadence logic already works in,
   * and the cadence note at the end of each block is placed separately - so this
   * only affects full-measure notes the weighted picker chooses *mid-phrase*.
   *
   * It is a bias and never a ban: a selection of nothing but whole notes still
   * has to be fillable, and the rhythm checks assert that generation succeeds on
   * exactly the selections a reference solver proves solvable.
   */
  const MID_PHRASE_FULL_MEASURE_PENALTY = 0.1;
  const phrasePenaltyFor = (r: Rhythm, beat: number): number => {
    if (r.totalValue < timeSig.tsPerMeasure) return 1;
    const measure = Math.floor(beat / timeSig.tsPerMeasure);
    const endsAPhrase = measure % 4 === 3 || measure === measures - 1;
    return endsAPhrase ? 1 : MID_PHRASE_FULL_MEASURE_PENALTY;
  };

  // --- Main Generation Loop ---
  while (currentBeat < totalBeats) {
    // --- Determine Current Cadence Block Target ---
    const currentMeasure = Math.floor(currentBeat / timeSig.tsPerMeasure);
    const measuresUntilNextCadence = 4 - (currentMeasure % 4);
    const beatsAtNextCadence =
      (Math.floor(currentMeasure / 4) + 1) * 4 * timeSig.tsPerMeasure;

    // Ensure target doesn't exceed total beats
    const blockEndTarget = Math.min(beatsAtNextCadence, totalBeats);
    let sectionEndTarget = blockEndTarget;

    // Target beat *before* placing the final long note, if enforcing cadence.
    // The space reserved has to match the note that will actually go there:
    // interior phrase endings take the shorter note, and reserving the long
    // one for them would leave the bar short.
    const finalBlock = blockEndTarget >= totalBeats;
    const cadenceDuration = !finalBlock
      ? interiorCadenceFigure
        ? interiorCadenceFigure.held.totalValue + BEAT_UNIT
        : interiorCadenceRhythm
          ? interiorCadenceRhythm.totalValue
          : longestDuration
      : longestDuration;
    if (enforceCadence && currentBeat !== cadenceOptOutAt) {
      sectionEndTarget = blockEndTarget - cadenceDuration;
    }

    // Handle edge case: If the block is shorter than the longest note
    if (enforceCadence && sectionEndTarget < currentBeat) {
      // This implies the remaining space is less than longestDuration.
      // Fill the rest of the block without forcing the long note.
      sectionEndTarget = blockEndTarget;
    }


    // The fill is a depth-first walk, and a greedy walk can paint itself into a
    // corner: a half rest in 3/4 leaves 8 units that nothing can occupy, and no
    // amount of looking one step ahead catches every such case. So each choice
    // is recorded, and a dead end rewinds to the last one, marks it unusable at
    // that position, and takes a different route. A selection is only refused
    // once every route has been tried.
    const blockStartBeat = currentBeat;
    const blockStartResultLen = result.length;
    let fillFailed = false;
    const trail: { beat: number; resultLen: number; name: string }[] = [];
    const blocked = new Map<number, Set<string>>();
    let backtracks = 0;
    const maxBacktracks = 400;

    const backtrack = (): boolean => {
      if (trail.length === 0 || backtracks >= maxBacktracks) return false;
      backtracks++;
      const step = trail.pop() as { beat: number; resultLen: number; name: string };
      // Everything explored beyond this decision belongs to the subtree we are
      // abandoning, so its exclusions no longer apply.
      for (const beat of [...blocked.keys()]) {
        if (beat > step.beat) blocked.delete(beat);
      }
      const excluded = blocked.get(step.beat) ?? new Set<string>();
      excluded.add(step.name);
      blocked.set(step.beat, excluded);

      result.length = step.resultLen;
      currentBeat = step.beat;
      const undone = rhythms.find((r) => r.name === step.name);
      if (undone) {
        const used = rhythmTimeUsed.get(step.name) ?? 0;
        rhythmTimeUsed.set(step.name, Math.max(0, used - undone.totalValue));
      }
      return true;
    };

    // --- Inner loop: Fill until sectionEndTarget ---
    while (currentBeat < sectionEndTarget) {
      const remainingBeatsInSection = sectionEndTarget - currentBeat;
      const currentMeasurePosition = currentBeat % timeSig.tsPerMeasure;
      const measureRemaining = timeSig.tsPerMeasure - currentMeasurePosition;

      // Choices already shown to dead-end from this exact position.
      const blockedHere = blocked.get(currentBeat);

      // Filter possible rhythms using the already filtered list
      let possibleRhythms = rhythms.filter((r) => {
        if (blockedHere?.has(r.name)) return false;
        // Basic length check for this section
        if (r.totalValue > remainingBeatsInSection) return false;
        // Check measure fit. A note may run past the barline only when ties
        // are on, in which case the writer splits it into tied notes either
        // side of the bar. Patterns and rests never cross one.
        if (r.totalValue > measureRemaining && !canCrossBarline(r)) return false;
        if (!crossesCleanly(r, measureRemaining)) return false;

        // --- Placement Rules ---
        // In L:1/32 a beat starts at every multiple of BEAT_UNIT; the "and"
        // falls half a beat in, the sixteenth off-beats a quarter and three
        // quarters in. Allow up to a dotted quarter on an "and", nothing a beat
        // long or longer on a sixteenth.
        if (timeSig.tsPerMeasure >= BEAT_UNIT) {
          const pos = currentMeasurePosition % BEAT_UNIT;
          if (pos === BEAT_UNIT / 4 || pos === (3 * BEAT_UNIT) / 4) {
            // 16th-note off-beats: block quarter-note or longer
            if (r.totalValue >= 8) return false;
          } else if (pos === BEAT_UNIT / 2) {
            // "and" of each beat: block half-note or longer (allow quarter/dotted-quarter)
            if (r.totalValue >= 16) return false;
          }
        }
        // After a very short note (sixteenth or shorter), don't allow a large jump to a long note
        if (result.length > 0) {
          const lastRhythm = result[result.length - 1];
          if (lastRhythm.totalValue <= 4 && r.totalValue >= 16) return false;
        }
        // --- End Placement Rules ---

        // --- Lookahead: prevent placing a rhythm that would leave an insoluble gap ---
        if (leavesInsolubleGap(r, currentMeasurePosition)) return false;
        // --- End Lookahead ---

        // --- Pattern Fit Check ---
        if (r.pattern) {
          const patternTotal = r.abcValue.reduce(
            (sum, v) => sum + abcDuration(v),
            0
          );
          if (currentBeat + patternTotal > sectionEndTarget) return false;
          if (patternTotal > measureRemaining) return false;
          // Add pattern-specific placement rules if needed
        }
        // --- End Pattern Check ---

        return true;
      });

      // Handle case where no rhythm fits after applying placement rules
      if (possibleRhythms.length === 0) {

        // Fallback 1: Try to find an exact fit for the remaining part of the measure
        // Ensure we are looking at the initially filtered 'rhythms' list
        const exactFitForMeasure = rhythms.find(
          (r) =>
            !blockedHere?.has(r.name) &&
            r.totalValue === measureRemaining && // Exactly fits the measure
            r.totalValue <= remainingBeatsInSection && // Also fits in the section
            r.totalValue > 0 && // Must have a positive duration
            !r.pattern // Prefer non-patterns for simple fill, can be adjusted
        );

        if (exactFitForMeasure) {
          possibleRhythms = [exactFitForMeasure];
        } else {
          // Fallback 2: Try to find the largest rhythm that fits the measure and section
          const bestFittingFallback = rhythms
            .filter(
              (r) =>
                !blockedHere?.has(r.name) &&
                (r.totalValue <= measureRemaining || canCrossBarline(r)) && // Must fit the measure, or be allowed to tie past it
                crossesCleanly(r, measureRemaining) && // ...and split into two undotted halves
                r.totalValue <= remainingBeatsInSection && // Must fit in the section
                r.totalValue > 0 && // Must have a positive duration
                // Placing a note the lookahead rejected is what leaves a
                // measure that can never be completed - and the abort that
                // follows drops the rest of the bar, running two half-filled
                // measures together.
                !leavesInsolubleGap(r, currentMeasurePosition)
            )
            .sort((a, b) => b.totalValue - a.totalValue); // Sort descending to get largest fit first

          if (bestFittingFallback.length > 0) {
            possibleRhythms = [bestFittingFallback[0]]; // Take the largest one that fits
          } else if (backtrack()) {
            // Rewound to the previous choice with that route excluded; retry.
            continue;
          } else {
            fillFailed = true;
            break; // Break from the inner while loop
          }
        }
      }

      // Select rhythm randomly (weighted)
      const weights = possibleRhythms.map((r) => {
        const variety = Math.max(1, 5 - measuresUsedBy(r.name));
        const speed = options.favorLongerNotes ? speedFactorFor(r) : 1;
        const bias = (options.weightBias?.[r.name] ?? 1) * (options.positionWeight?.(r, currentMeasurePosition) ?? 1);
        // Never zero: a rhythm turned all the way down still has to be
        // placeable, or a selection of nothing else has no way to fill a bar.
        const biased = Math.max(0.001, bias);
        const flow = options.beatFlow && timeSig.tsPerMeasure >= BEAT_UNIT ? flowWeight(r, result, currentBeat, BEAT_UNIT) : 1;
        return variety * r.weight * phrasePenaltyFor(r, currentBeat) * speed * biased * flow;
      });
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      let random = Math.random() * totalWeight;
      let selectedRhythm = possibleRhythms[0]; // Default
      for (let i = 0; i < possibleRhythms.length; i++) {
        if (weights[i] <= 0) continue;
        random -= weights[i];
        if (random <= 0) {
          selectedRhythm = possibleRhythms[i];
          break;
        }
      }

      trail.push({
        beat: currentBeat,
        resultLen: result.length,
        name: selectedRhythm.name,
      });

      // Add selected rhythm(s) to result
      if (selectedRhythm.pattern) {
        let patternBeat = 0;
        // The pattern's chord begins on its first sung note. A pattern that
        // opens with a rest (eighth rest, eighth) used to be "started" by the
        // rest, which never takes a chord, so the eighth had no chord of its
        // own: it was treated as the tail of the chord before the rest, and
        // with stepwise eighths all four parts had to creep out of that chord
        // by step. It failed 29 exercises in 40.
        const firstSung = Math.max(0, selectedRhythm.abcValue.findIndex((v) => !isRestValue(v)));
        selectedRhythm.abcValue.forEach((abcVal, i) => {
          // A pattern element carries its own rest marker, so the rest flag
          // comes from the element rather than from the pattern as a whole.
          const noteValue = abcDuration(abcVal);
          const isRest = isRestValue(abcVal);
          const noteRhythm: RhythmWithPattern = {
            ...selectedRhythm,
            name: selectedRhythm.name,
            abcValue: [abcVal],
            totalValue: noteValue,
            meterValue: [selectedRhythm.meterValue[i]],
            isPatternNote: true,
            isPatternStart: i === firstSung,
            isPatternEnd: i === selectedRhythm.abcValue.length - 1,
            patternIndex: i,
            weight: selectedRhythm.weight,
            pattern: true,
            rest: isRest,
            oddsWeight: selectedRhythm.oddsWeight,
            maxRng: selectedRhythm.maxRng,
            symbol: selectedRhythm.symbol,
          };
          result.push(noteRhythm);
          patternBeat += noteValue;
        });
        currentBeat += patternBeat;
      } else {
        const rhythmWithPattern: RhythmWithPattern = {
          ...selectedRhythm,
          isPatternNote: false,
          isPatternStart: false,
          isPatternEnd: false,
          patternIndex: null,
        };
        result.push(rhythmWithPattern);
        currentBeat += selectedRhythm.totalValue;
      }
      // Update usage
      rhythmTimeUsed.set(
        selectedRhythm.name,
        (rhythmTimeUsed.get(selectedRhythm.name) || 0) + selectedRhythm.totalValue
      );
    } // --- End Inner loop ---

    if (fillFailed) {
      // Every route through this block failed. If the only thing constraining
      // it was the reserved cadence note, hand the block back and refill it
      // without one before giving up.
      if (sectionEndTarget < blockEndTarget && cadenceOptOutAt !== blockStartBeat) {
        result.length = blockStartResultLen;
        currentBeat = blockStartBeat;
        cadenceOptOutAt = blockStartBeat;
        continue;
      }
      currentBeat = sectionEndTarget; // Give up on this block.
    }

    // --- Place Cadence Note (Longest Single Rhythm) ---
    // Check if we are at a cadence point (or the very end) AND if the block was long enough
    if (
      enforceCadence &&
      currentBeat === sectionEndTarget &&
      blockEndTarget > sectionEndTarget
    ) {
      if (currentBeat < totalBeats) {
        // Ensure we haven't already finished
        // The last phrase ending gets the long note; the ones on the way there
        // settle for less, so the piece keeps moving between phrases.
        const interiorFigure = !finalBlock ? interiorCadenceFigure : null;
        const chosenCadenceRhythm = interiorFigure
          ? interiorFigure.held
          : !finalBlock && interiorCadenceRhythm
            ? interiorCadenceRhythm
            : longestSingleRhythm;
        const cadenceRhythm: RhythmWithPattern = {
          ...chosenCadenceRhythm,
          isPatternNote: false,
          isPatternStart: false,
          isPatternEnd: false,
          patternIndex: null,
          isCadenceEnd: true, // Mark as cadence end
          cadenceType: selectedCadences[cadenceIndex]?.type || "Unknown", // Add cadence type
        };
        result.push(cadenceRhythm);
        // Advance by the note actually placed, not by the longest available - an
        // interior cadence takes the shorter one, and stepping past the long
        // duration left that much of the bar unwritten.
        currentBeat += chosenCadenceRhythm.totalValue;
        // The breath after the arrival. Emphatically NOT marked isCadenceEnd:
        // that flag drives cadencePlanIndex in chord-generation, and a second
        // one here would consume the next phrase's planned cadence and leave the
        // last phrase of the exercise with none.
        if (interiorFigure) {
          // Rest a little more often than not: the breath is the default shape
          // of a phrase ending, and the pickup is the variation on it.
          const tail =
            interiorFigure.breath && interiorFigure.pickup
              ? Math.random() < 0.6
                ? interiorFigure.breath
                : interiorFigure.pickup
              : (interiorFigure.breath ?? interiorFigure.pickup)!;
          result.push({
            ...tail,
            isPatternNote: false,
            isPatternStart: false,
            isPatternEnd: false,
            patternIndex: null,
            isCadenceEnd: false,
            isPhraseBreath: true,
          } as RhythmWithPattern);
          currentBeat += tail.totalValue;
        }
        cadenceIndex++; // Move to the next planned cadence
      } else {
        // This case should ideally not be reached due to outer loop condition
      }
    } else if (currentBeat < blockEndTarget) {
      // If the inner loop broke early OR the block was too short for longest note,
      // we might have a gap before the blockEndTarget. Fill it? Or just move on?
      // For now, let's just log and move to the next block boundary by setting currentBeat.
      // A more robust solution might involve gap filling here.
      currentBeat = blockEndTarget;
    }
    // If currentBeat >= blockEndTarget, the loop condition `currentBeat < totalBeats` will handle termination or continuation.
  } // --- End Outer Loop ---

  // --- Final Validation ---
  const finalGeneratedBeats = result.reduce((sum, r) => sum + r.totalValue, 0);
  if (finalGeneratedBeats !== totalBeats) {
    // Consider adding logic to trim or pad the result if necessary
  }


  // A short result is never usable: the caller lays it out measure by measure,
  // so the missing beats surface as a measure that does not add up rather than
  // as an error. Unison used to check this itself and choral never did, which
  // left choral silently producing malformed measures for any selection that
  // cannot tile the meter. Fail here instead, once, for every caller.
  if (finalGeneratedBeats !== totalBeats) {
    throw new Error(
      `The selected rhythms can't fill ${measures} measure(s) of ${timeSig.name} ` +
        `(filled ${finalGeneratedBeats} of ${totalBeats}). Add a shorter rhythm.`
    );
  }

  return result;
}
