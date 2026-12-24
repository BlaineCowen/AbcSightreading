/**
 * Does every kind of exercise the app offers actually generate?
 *
 * Not a unit test: it walks the configuration space a user can actually reach -
 * every UIL level, with that level's own voicings, keys, chords, rhythms,
 * ranges and max skip, across every meter, texture and a spread of lengths,
 * and Unison's compound meters (6/8, 9/8, 12/8), and the NYSSMA Voice levels
 * (Unison presets) in every key and meter each draws from -
 * and reports the failure rate per cell.
 *
 * It exists because narrow checks lie. Every earlier "0% failures" in this
 * project was measured at 4/4, eight bars, with hand-picked ranges; the first
 * sweep that walked the real space found 55%. A cell here is a thing a choir
 * director can select, so a cell that fails is an exercise someone cannot get.
 */
import { melodyFirstFor } from "../src/lib/two-part-treble";
import { skipLevelFor } from "../src/lib/uil-skips";
import { ssaLevelFor } from "../src/lib/three-part-treble";
import { MINOR_KEYS } from "../src/lib/minor-degrees";
import { generateChoralExercise } from "../src/lib/generateChoral";
import { createNewSr } from "../src/lib/generateUnison";
import { uilPresets } from "../src/lib/uil-presets";
import { nyssmaGenerationParams, nyssmaVoiceLevels } from "../src/lib/nyssma-presets";
import { chords as fullChordSet } from "../src/resources/chords";
import { rhythms as allRhythms } from "../src/resources/rhythms";
import { canFillExercise } from "../src/lib/rhythm-feasibility";
import { COMPOUND_METER_NAMES, timeSignatureFor } from "../src/lib/meter";
import { DEFAULT_RHYTHM_NAMES } from "../src/lib/selectable-rhythms";
import { TIME_SIGS, choralSelectable, presetVoicing } from "./generation-fixtures";
import { progressionsFromEnv } from "../src/lib/skip-settings";

const RUNS = Number(process.env.RUNS ?? 12);

/**
 * Eighths held to steps and repeats - ON, because that is what the app ships.
 *
 * It used to be opt-in via STEPWISE_EIGHTHS=1, which was right while the option
 * was off by default. It is on by default now, so a plain `bun run sweep` has
 * to sweep what a director actually gets: otherwise the headline figure reads
 * 0.05% while the exercises people generate fail at 1.76%, and the gate is
 * measuring something nobody uses. `STEPWISE_EIGHTHS=0` sweeps with it off.
 */
const STEPWISE = process.env.STEPWISE_EIGHTHS !== "0";
/**
 * Unison and NYSSMA cells decide chord progressions as the page does
 * (skip-settings `progressionForPolicy`: over a progression whenever the line
 * may skip). It was off unless PROGRESSIONS=1, so after the page made it
 * always on the gate swept exercises nobody got. PROGRESSIONS=1 or 0 still
 * forces it either way, to compare. ONLY_UNISON=1 skips the Choral cells.
 */
const PROGRESSIONS = process.env.PROGRESSIONS;
const ONLY_UNISON = process.env.ONLY_UNISON === "1";

/**
 * Not a failure, a quality: how many short notes (an eighth or less) are
 * approached or left by skip, across the choral exercises that generated. With
 * the stepwise rule on it is about 1%; with STEPWISE_EIGHTHS=0 it is the
 * baseline, around 37%. A rest breaks the line, so the note beside one is not
 * counted against. In the bass only the approach counts: a bass may leave an
 * eighth by leap (G G c2), just not arrive on one by leap (G c G2).
 */
const shortTally = { notes: 0, skipped: 0 };
function tallyShortNotes(voices: any[][]) {
  for (const voice of voices) {
    const isBass = voice.find((n: any) => n.order !== undefined)?.order === 0;
    for (let k = 0; k < voice.length; k++) {
      const n = voice[k];
      if (n.rest || n.length > 4) continue;
      shortTally.notes++;
      const skips = (m: any) => m && !m.rest && Math.abs(m.pitchValue - n.pitchValue) > 1;
      if (skips(voice[k - 1]) || (!isBass && skips(voice[k + 1]))) shortTally.skipped++;
    }
  }
}

/**
 * The generator narrates itself at length - every note, every retry. That is
 * useful when chasing one exercise and ruinous across thousands: it dominated
 * the runtime and buried the report. Kept for the report itself.
 */
const realLog = console.log;
const quiet = { log: () => {}, warn: () => {}, error: () => {} };
function silenced<T>(fn: () => T): T {
  const { log, warn, error } = console;
  Object.assign(console, quiet);
  try { return fn(); } finally { Object.assign(console, { log, warn, error }); }
}

type Cell = { label: string; runs: number; fails: number; errors: Set<string> };
const cells: Cell[] = [];

function run(label: string, make: () => void) {
  const cell: Cell = { label, runs: RUNS, fails: 0, errors: new Set() };
  for (let i = 0; i < RUNS; i++) {
    try { silenced(make); } catch (e: any) {
      cell.fails++;
      cell.errors.add(String(e?.message ?? e).slice(0, 80));
    }
  }
  cells.push(cell);
  return cell;
}

if (!ONLY_UNISON) { // ONLY_UNISON=1 skips the Choral cells, to check Unison alone
// ----------------------------------------------------------------- choral
for (const [levelName, preset] of Object.entries<any>(uilPresets)) {
  const rhythms = allRhythms.filter(
    (r) => preset.allowedRhythmNames.includes(r.name) && choralSelectable(r) && !r.rest
  );
  for (const voicingName of preset.allowedVoicings) {
    const partsObject = presetVoicing(voicingName, preset);
    if (!partsObject) { realLog(`!! unknown voicing ${voicingName} in ${levelName}`); continue; }
    for (const tsName of Object.keys(TIME_SIGS)) {
      const timeSig = TIME_SIGS[tsName];
      const usable = rhythms.filter((r) => r.totalValue <= timeSig.tsPerMeasure);
      // The measure picker offers exactly these. The levels declare 24-56, but
      // the component pins to 8 and offers no more than 16 - sweeping 48 would
      // be testing an exercise nobody can ask for, and they are the slow ones.
      for (const measures of [2, 4, 8, 16]) {
        if (!usable.length || !canFillExercise(usable, timeSig.tsPerMeasure, measures * timeSig.tsPerMeasure)) {
          continue; // the UI will not let this be generated either
        }
        for (const key of preset.allowedKeys) {
          run(`${levelName} | ${voicingName} | ${key} | ${tsName} | ${measures}m`, () => {
            tallyShortNotes(generateChoralExercise({
              key, timeSig, partsObject, measures,
              maxSkip: preset.maxSkip, bpm: 72, selectedRhythms: usable,
              chords: fullChordSet, accidentalsByStep: true, nctProbability: 0.25,
              chromaticFrequency: 1, allowedChordNames: preset.allowedChordNames,
              voiceTexture: "full", stepwiseEighths: STEPWISE,
              // As the page asks: two treble parts at Levels 1-2 are written melody first.
              melodyFirst: melodyFirstFor(levelName), skipLevel: skipLevelFor(levelName), breathRests: !preset.noRests, cadenceTypes: preset.allowedCadenceTypes, dottedOnStrongBeats: !!preset.dottedOnStrongBeats, ssaLevel: ssaLevelFor(levelName), partWriterLevel: preset.level,
              // PICKUP=1: every Choral exercise asks for a pickup (pickup.ts).
              pickup: process.env.PICKUP === "1",
            } as any).voiceNotes);
          });
        }
      }
    }
  }
}

// --------------------------------------------------------------- textures
const l5 = uilPresets["UIL 5"];
for (const voiceTexture of ["full", "staggered"]) {
  for (const voicingName of l5.allowedVoicings) {
    const partsObject = presetVoicing(voicingName, l5);
    const usable = allRhythms.filter(
      (r) => l5.allowedRhythmNames.includes(r.name) && choralSelectable(r) && !r.rest
    );
    run(`texture ${voiceTexture} | ${voicingName} | 16m`, () => {
      generateChoralExercise({
        key: "C", timeSig: TIME_SIGS["4/4"], partsObject, measures: 16,
        maxSkip: l5.maxSkip, bpm: 72, selectedRhythms: usable, chords: fullChordSet,
        accidentalsByStep: true, nctProbability: 0.25, chromaticFrequency: 3,
        allowedChordNames: l5.allowedChordNames, voiceTexture,
        stepwiseEighths: STEPWISE,
      } as any);
    });
  }
}

} // ONLY_UNISON
// ----------------------------------------------------------------- unison
// One loop over every meter Unison offers. Choral offers no compound meter;
// Unison and rhythm-only do, with the Core set the picker starts on, and
// Counting (Eastman: 1 la li), the system that spells compound beats.
const UNISON_METERS = [
  { tsName: "4/4", rhythmNames: ["quarter", "half", "eighthEighth", "dotHalf"], syllableSystemId: "kodaly" },
  { tsName: "3/4", rhythmNames: ["quarter", "half", "eighthEighth", "dotHalf"], syllableSystemId: "kodaly" },
  { tsName: "2/4", rhythmNames: ["quarter", "half", "eighthEighth", "dotHalf"], syllableSystemId: "kodaly" },
  ...COMPOUND_METER_NAMES.map((tsName) => ({
    tsName, rhythmNames: DEFAULT_RHYTHM_NAMES.compound, syllableSystemId: "counting",
  })),
];
for (const rhythmOnly of [false, true]) {
  for (const { tsName, rhythmNames, syllableSystemId } of UNISON_METERS) {
    for (const clef of ["treble", "bass", "alto", "tenor"]) {
      for (const measures of [1, 2, 4, 8, 16]) {
        if (rhythmOnly && clef !== "treble") continue; // one staff, one clef
        run(`unison ${rhythmOnly ? "rhythm" : "pitched"} | ${clef} | ${tsName} | ${measures}m`, () => {
          createNewSr({
            bpm: 60, clef, selectedClef: clef,
            timeSig: timeSignatureFor(tsName), selectedTimeSignature: tsName,
            measures, maxSkip: 4, tempo: 60, range: { min: 14, max: 21 },
            selectedRhythms: rhythmNames,
            rhythms: allRhythms.filter((r) => rhythmNames.includes(r.name)),
            scaleDegrees: new Set([1, 2, 3, 4, 5, 6, 7]),
            key: "C", chords: ["1", "2", "3", "4", "5", "6", "7"],
            showSolfege: !rhythmOnly, rhythmOnly, progressions: progressionsFromEnv(PROGRESSIONS, 4),
            // As the page sends every sung line (line-proportions.ts unisonProportions).
            ...(rhythmOnly ? {} : { beatFlow: true, phrasing: "tune" }),
            showRhythmSyllables: true, syllableSystemId,
            partsObject: { numofParts: 1, parts: { Unison: {
              chordNoteObject: [], order: 0, smallName: "U", selectedRange: [14, 21] } } },
          } as any);
        });
      }
    }
  }
}

// ------------------------------------------------------------ unison minor
// The minor keys (minor-degrees.ts), natural, harmonic (raised 7) and melodic
// (raised 6 and 7), over the whole scale and over la do mi alone, in the
// simple meters and 6/8. MINOR=0 leaves them out.
if (process.env.MINOR !== "0") {
  const SCALES = [
    { name: "natural", sharps: [] as number[] },
    { name: "harmonic", sharps: [7] },
    { name: "melodic", sharps: [6, 7] },
  ];
  for (const key of MINOR_KEYS) {
    for (const tsName of ["4/4", "3/4", "2/4", "6/8"]) {
      const compound = tsName === "6/8";
      const rhythmNames = compound ? DEFAULT_RHYTHM_NAMES.compound : ["quarter", "half", "eighthEighth", "dotHalf"];
      for (const degrees of [[1, 2, 3, 4, 5, 6, 7], [1, 3, 5]]) {
        for (const scale of SCALES) {
          for (const measures of [4, 8, 16]) {
            run(`unison minor | ${key} | ${scale.name} | ${degrees.length === 7 ? "all" : "1 3 5"} | ${tsName} | ${measures}m`, () => {
              createNewSr({
                bpm: 60, clef: "treble", selectedClef: "treble",
                timeSig: timeSignatureFor(tsName), selectedTimeSignature: tsName,
                measures, maxSkip: 4, tempo: 60, range: { min: 14, max: 21 },
                selectedRhythms: rhythmNames,
                rhythms: allRhythms.filter((r) => rhythmNames.includes(r.name)),
                scaleDegrees: degrees, selectedSharpDegrees: scale.sharps, selectedFlatDegrees: [],
                key, showSolfege: true, rhythmOnly: false, progressions: progressionsFromEnv(PROGRESSIONS, 4),
                beatFlow: true, phrasing: "tune",
                showRhythmSyllables: false, syllableSystemId: "kodaly",
                partsObject: { numofParts: 1, parts: { Unison: {
                  chordNoteObject: [], order: 0, smallName: "U", selectedRange: [14, 21] } } },
              } as any);
            });
          }
        }
      }
    }
  }
}

// ----------------------------------------------------------------- NYSSMA
// Each NYSSMA Voice level (Unison page) in every key and meter it draws from,
// both clefs, at the lengths the measure picker offers around its 8. What the
// exercises contain is scripts/check-nyssma.ts; this is whether they generate.
for (const level of nyssmaVoiceLevels) {
  for (const key of level.keys) {
    for (const meter of level.meters) {
      for (const clef of ["treble", "bass"]) {
        for (const measures of [4, 8, 16]) {
          run(`nyssma ${level.short} | ${key} | ${meter} | ${clef} | ${measures}m`, () => {
            const params = nyssmaGenerationParams(level, { key, meter, clef, anchor: clef === "bass" ? 7 : 14, measures });
            createNewSr({ ...params, progressions: progressionsFromEnv(PROGRESSIONS, params.maxSkip) } as any);
          });
        }
      }
    }
  }
}

// ------------------------------------------------------------------ report
const bad = cells.filter((c) => c.fails > 0).sort((a, b) => b.fails - a.fails);
const totalRuns = cells.reduce((s, c) => s + c.runs, 0);
const totalFails = cells.reduce((s, c) => s + c.fails, 0);
realLog("\n=== SWEEP ===");
realLog(`${cells.length} cells, ${totalRuns} exercises, ${RUNS} per cell`);
realLog(`failures: ${totalFails} (${((totalFails / totalRuns) * 100).toFixed(2)}%)`);
realLog(`cells with any failure: ${bad.length}`);
realLog(`stepwise eighths: ${STEPWISE ? "on" : "off"}`);
realLog(
  `short notes: ${shortTally.notes}, approached/left by skip: ${shortTally.skipped} ` +
    `(${((shortTally.skipped / Math.max(shortTally.notes, 1)) * 100).toFixed(1)}%)`
);
if (bad.length) {
  realLog("\nworst cells:");
  for (const c of bad.slice(0, 25)) {
    realLog(`  ${Math.round((c.fails / c.runs) * 100).toString().padStart(3)}%  ${c.label}`);
    for (const e of c.errors) realLog(`         ${e}`);
  }
}
