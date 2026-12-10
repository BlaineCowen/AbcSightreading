/**
 * Printable sight-reading worksheets (/worksheets, and the PDFs made from it
 * by scripts/worksheets-pdf.ts): a set of exercises at a NYSSMA, TMEA
 * All-State or UIL level, or a step of a band instrument's course (chair
 * tests), each written by the same generator and settings the practice page
 * uses. Each sheet's QR code opens the practice page at its level
 * (practiceHref).
 *
 * A set is either one level ("top": every exercise at the level chosen) or a
 * climb ("progressive": the exercises walk up the levels from the first to
 * the one chosen, easiest first).
 *
 * Under the notes: nothing, movable-do solfège, or note names (Blaine,
 * 3 December 2026: an option on the sheets instead of an answer key). Each is
 * the same score written by the generator's own lyric line, so it cannot
 * disagree with the notes; scripts/worksheet-answer-check.ts checks the
 * syllables and names against the pitches independently anyway. A band
 * instrument reads note names, never solfège (unison-and-levels.md).
 *
 * UIL exercises are 8 bars, as the Choral page starts every level.
 */
import { courseFocus, unisonProportions } from "./line-proportions";
import { createNewSr, assembleUnisonAbc, type UnisonScore } from "./generateUnison";
import { nyssmaGenerationParams, nyssmaVoiceLevels, type NyssmaLevel } from "./nyssma-presets";
import { drawTmeaMeter, tmeaGenerationParams, tmeaPartLevel, TMEA_PARTS, type TmeaPart } from "./tmea-presets";
import { uilPresets } from "./uil-presets";
import { generateChoralExercise, renderChoral, type ChoralRenderInput } from "./generateChoral";
import { presetVoicing, choralSelectable } from "./choral-voicings";
import { timeSignatureFor } from "./meter";
import { chords as fullChordSet } from "../resources/chords";
import { rhythms as allRhythms } from "../resources/rhythms";
import { unisonProbabilityFor } from "./unison-spans";
import { rhymeProbabilityFor } from "./rhyming-phrases";
import { melodyFirstFor } from "./two-part-treble";
import { skipLevelFor } from "./uil-skips";
import { ssaLevelFor } from "./three-part-treble";
import type { LinkedExercise } from "./exercise-link";
import { TRACKS, trackById, trackHref } from "./curriculum/tracks";
import { COURSE_REST_BIAS } from "./curriculum/options";
import { placeSpan } from "./unison-pools";
import { selectableRhythmsFor } from "./selectable-rhythms";
import { meterKindOf } from "./meter";

export type WorksheetFamily = "nyssma" | "tmea" | "uil" | "band" | "orchestra";
/** How many exercises a set may have. */
export const COUNTS = [5, 10, 20, 40] as const;
export type WorksheetCount = (typeof COUNTS)[number];
/** What prints under the notes. */
export type UnderNotes = "none" | "solfege" | "names";
export const UNDER_LABEL: Record<UnderNotes, string> = { none: "Nothing", solfege: "Solfège (movable do)", names: "Note names" };
export type WorksheetMode = "top" | "progressive";

/** What a worksheet is: everything needed to write it again (another draw). */
export interface WorksheetSpec {
  family: WorksheetFamily;
  /** NYSSMA I-V and TMEA I-IV as 1-5, UIL 1-5, band the course step number. */
  level: number;
  /** NYSSMA: "treble" | "bass". TMEA: a part. UIL: a voicing name. Band: a course id ("band-trumpet"). */
  voice: string;
  count: WorksheetCount;
  mode: WorksheetMode;
}

export interface WorksheetExercise {
  /** "NYSSMA Level III", "TMEA Level II · Alto", "UIL Level 4" */
  levelLabel: string;
  key: string;
  meter: string;
  /** The exercise as printed, with each choice of what goes under the notes. */
  abc: Record<UnderNotes, string>;
  /** What exercise-link.ts packs for the QR code. */
  linked: LinkedExercise;
}

// ── The families ────────────────────────────────────────────────────────────

const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

/** A course's note exercises start at step 3; every instrument of a family is on the same sequence. */
const BAND_TRACKS = TRACKS.filter((t) => t.family === "band");
const BAND_STEPS = BAND_TRACKS[0].steps.filter((s) => s.notes);
const STRING_TRACKS = TRACKS.filter((t) => t.family === "strings");
const STRING_STEPS = STRING_TRACKS[0].steps.filter((s) => s.notes);
/** The families written from an instrument course (band.ts, orchestra.ts). */
export const isCourse = (family: WorksheetFamily) => family === "band" || family === "orchestra";

export const FAMILIES: Record<WorksheetFamily, {
  name: string;
  /** Shorter, for headers. */
  short: string;
  /** What its levels are called. */
  unit: "Level" | "Step";
  /** What may print under the notes (an instrument reads names, never solfège). */
  under: UnderNotes[];
  levels: { n: number; label: string; summary: string }[];
  voices: { id: string; label: string }[];
  defaultVoice: string;
}> = {
  nyssma: {
    name: "NYSSMA Voice",
    short: "NYSSMA",
    unit: "Level",
    under: ["none", "solfege", "names"],
    levels: nyssmaVoiceLevels.map((l, i) => ({ n: i + 1, label: `Level ${ROMAN[i]}`, summary: l.summary })),
    voices: [
      { id: "treble", label: "Treble clef" },
      { id: "bass", label: "Bass clef" },
    ],
    defaultVoice: "treble",
  },
  tmea: {
    name: "Texas All-State (TMEA)",
    short: "TMEA All-State",
    unit: "Level",
    under: ["none", "solfege", "names"],
    levels: ([1, 2, 3, 4] as const).map((n) => ({ n, label: `Level ${ROMAN[n - 1]}`, summary: tmeaPartLevel(n, "Soprano").summary.replace(/^[^·]*· /, "") })),
    voices: TMEA_PARTS.map((p) => ({ id: p, label: p })),
    defaultVoice: "Soprano",
  },
  uil: {
    name: "Texas UIL Choir",
    short: "UIL",
    unit: "Level",
    under: ["none", "solfege", "names"],
    levels: Object.values(uilPresets).map((p) => ({ n: p.level, label: `Level ${p.level}`, summary: `${p.allowedKeys.join(", ")} · ${p.allowedMeters.join(", ")}` })),
    voices: [
      { id: "2 Part Treble", label: "Two-part treble (SA)" },
      { id: "2 Part Tenor/Bass", label: "Two-part tenor-bass (TB)" },
      { id: "3 Part Treble", label: "SSA" },
      { id: "3 Part Mixed", label: "SAB" },
      { id: "3 Part Tenor/Bass", label: "TTB" },
      { id: "4 Part Mixed", label: "SATB" },
    ],
    defaultVoice: "4 Part Mixed",
  },
  band: {
    name: "Band",
    short: "Band",
    unit: "Step",
    under: ["none", "names"],
    levels: BAND_STEPS.map((s) => ({ n: s.number, label: `Step ${s.number}`, summary: s.newNotes ?? s.title })),
    voices: BAND_TRACKS.map((t) => ({ id: t.id, label: t.name })),
    defaultVoice: "band-trumpet",
  },
  orchestra: {
    name: "Orchestra",
    short: "Orchestra",
    unit: "Step",
    under: ["none", "names"],
    levels: STRING_STEPS.map((s) => ({ n: s.number, label: `Step ${s.number}`, summary: s.newNotes ?? s.title })),
    voices: STRING_TRACKS.map((t) => ({ id: t.id, label: t.name })),
    defaultVoice: "orch-violin",
  },
};

export function voiceLabel(family: WorksheetFamily, voice: string): string {
  return FAMILIES[family].voices.find((v) => v.id === voice)?.label ?? voice;
}

/**
 * The level of each exercise in the set, in order. A climb spreads them
 * evenly from the family's first level to the one chosen, easiest first.
 */
export function levelsFor(spec: Pick<WorksheetSpec, "level" | "count" | "mode"> & { family?: WorksheetFamily }): number[] {
  const all = spec.family ? FAMILIES[spec.family].levels.map((l) => l.n) : Array.from({ length: spec.level }, (_, i) => i + 1);
  const upTo = all.filter((n) => n <= spec.level);
  if (spec.mode === "top" || upTo.length <= 1) return Array(spec.count).fill(spec.level);
  return Array.from({ length: spec.count }, (_, i) => upTo[Math.round((i * (upTo.length - 1)) / (spec.count - 1))]);
}

/** The worksheet's title: "NYSSMA Voice Level III · Bass clef" or "UIL Levels 1 to 5 · SATB". */
export function worksheetTitle(spec: WorksheetSpec): string {
  const f = FAMILIES[spec.family];
  const name = (n: number) => f.levels.find((l) => l.n === n)?.label.replace(`${f.unit} `, "") ?? String(n);
  const first = f.levels[0].n;
  const levels = spec.mode === "progressive" && spec.level > first
    ? `${f.unit}s ${name(first)} to ${name(spec.level)}`
    : `${f.unit} ${name(spec.level)}`;
  return `${f.name} ${levels} · ${voiceLabel(spec.family, spec.voice)}`;
}

// ── Writing one exercise ────────────────────────────────────────────────────

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** The generators talk on the console as they search; a worksheet of ten would bury it. */
function quietly<T>(fn: () => T): T {
  const saved = { log: console.log, warn: console.warn, info: console.info };
  const hush = () => {};
  Object.assign(console, { log: hush, warn: hush, info: hush });
  try {
    return fn();
  } finally {
    Object.assign(console, saved);
  }
}

/** The ABC with its tune header trimmed for a worksheet: no title, credit or MIDI line (the page footer carries the site). */
export function forPaper(abc: string): string {
  return abc
    .split("\n")
    .filter((line) => !/^T:|^C:|^%%MIDI/.test(line))
    .join("\n");
}

const NYSSMA_ANCHOR = { treble: 14, bass: 7 } as const;

function nyssmaExercise(n: number, clef: "treble" | "bass"): WorksheetExercise {
  const level: NyssmaLevel = nyssmaVoiceLevels[n - 1];
  const key = pick(level.keys);
  const meter = pick(level.meters);
  const params = nyssmaGenerationParams(level, { key, meter, clef, anchor: NYSSMA_ANCHOR[clef] });
  const [, , score] = quietly(() => createNewSr(params as any)) as [string, unknown, UnisonScore];
  return unisonExercise(`NYSSMA Level ${ROMAN[n - 1]}`, key, meter, score);
}

function tmeaExercise(n: number, part: TmeaPart): WorksheetExercise {
  const level = tmeaPartLevel(n as 1 | 2 | 3 | 4, part);
  const key = pick(level.keys);
  const meter = drawTmeaMeter(level.meters);
  const params = tmeaGenerationParams(level, { key, meter });
  const [, , score] = quietly(() => createNewSr(params as any)) as [string, unknown, UnisonScore];
  return unisonExercise(`TMEA All-State Level ${ROMAN[n - 1]} · ${part}`, key, meter, score);
}

function unisonExercise(levelLabel: string, key: string, meter: string, score: UnisonScore): WorksheetExercise {
  const write = (lyrics: "movable" | "names" | null) =>
    forPaper(assembleUnisonAbc(score, { showSolfege: !!lyrics, lyricSystem: lyrics ?? "movable", showRhythmSyllables: false }));
  return {
    levelLabel,
    key,
    meter,
    abc: { none: write(null), solfege: write("movable"), names: write("names") },
    linked: { kind: "unison", score },
  };
}

/** A course's note exercise (band or orchestra), as scripts/check-tracks.ts and the page's trackStepOptions write it, in the instrument's written key. */
function courseExercise(n: number, trackId: string): WorksheetExercise {
  const track = trackById[trackId] ?? trackById["band-trumpet"];
  const part = track.steps.find((s) => s.number === n)?.notes;
  if (!part) throw new Error(`${track.id} has no notes at step ${n}`);
  const key = pick(part.keys ?? ["C"]);
  const meter = pick(part.meters);
  const range = placeSpan(part.span ?? [0, 4], key, track.anchor, track.range) ?? { ...track.range };
  const pool = selectableRhythmsFor(meterKindOf(meter));
  const params = {
    bpm: part.bpm, tempo: part.bpm, clef: track.clef, selectedClef: track.clef,
    timeSig: timeSignatureFor(meter), selectedTimeSignature: meter,
    measures: part.measures, maxSkip: part.maxSkip ?? 2, range,
    rhythms: pool.filter((r) => part.rhythms.includes(r.name)), selectedRhythms: part.rhythms,
    scaleDegrees: part.scaleDegrees ?? [1, 3, 5], selectedSharpDegrees: part.sharps ?? [], selectedFlatDegrees: part.flats ?? [],
    key, showSolfege: false, lyricSystem: "names", rhythmOnly: false,
    showRhythmSyllables: false, syllableSystemId: "counting",
    moveOnEighthNotes: true, accidentalsFollowStep: true, allowTiesAcrossBarline: part.ties, progressions: part.progressions ?? true,
    // As the page sends a course step's note exercise (line-proportions.ts).
    ...unisonProportions({
      source: "course", selected: part.rhythms, rhythmOnly: false, exactSkips: false, restBias: COURSE_REST_BIAS,
      focus: courseFocus(track.steps, track.steps.findIndex((s) => s.number === n)),
    }),
    partsObject: { numofParts: 1, parts: { Unison: { order: 0, smallName: "U" } } },
  };
  const [, , score] = quietly(() => createNewSr(params as any)) as [string, unknown, UnisonScore];
  return unisonExercise(`${track.name} · Step ${n}`, key, meter, score);
}

/** A UIL level as the Choral page writes it (AbcjsChoral generate + applyLevel), at 8 bars. */
function uilExercise(n: number, voicing: string): WorksheetExercise {
  const levelKey = `UIL ${n}`;
  const preset = uilPresets[levelKey];
  const key = pick(preset.allowedKeys);
  const meter = pick(preset.allowedMeters);
  const timeSig = timeSignatureFor(meter);
  const partsObject = presetVoicing(voicing, preset);
  if (!partsObject) throw new Error(`No voicing ${voicing}`);
  const selectedRhythms = allRhythms.filter(
    (r: any) => preset.allowedRhythmNames.includes(r.name) && choralSelectable(r) && !r.rest && r.totalValue <= timeSig.tsPerMeasure
  );
  const out = quietly(() =>
    generateChoralExercise({
      key, timeSig, partsObject, measures: 8, maxSkip: preset.maxSkip, bpm: 72,
      selectedRhythms, chords: fullChordSet, accidentalsByStep: true, nctProbability: 0.1,
      chromaticFrequency: 1, stepwiseEighths: true, voiceTexture: "full",
      unisonProbability: unisonProbabilityFor(levelKey),
      rhymeProbability: rhymeProbabilityFor(levelKey),
      melodyFirst: melodyFirstFor(levelKey),
      skipLevel: skipLevelFor(levelKey),
      cadenceTypes: preset.allowedCadenceTypes,
      dottedOnStrongBeats: !!preset.dottedOnStrongBeats,
      breathRests: !preset.noRests,
      ssaLevel: ssaLevelFor(levelKey),
      partWriterLevel: preset.level,
    } as any)
  ) as { renderInput: ChoralRenderInput };
  const input = out.renderInput;
  return {
    levelLabel: `UIL Level ${n}`,
    key,
    meter,
    abc: {
      none: forPaper(renderChoral(input, { lyrics: null, chordSymbols: false })),
      solfege: forPaper(renderChoral(input, { lyrics: "movable", chordSymbols: false })),
      names: forPaper(renderChoral(input, { lyrics: "names", chordSymbols: false })),
    },
    linked: { kind: "choral", result: { exercise: input } },
  };
}

/** One exercise at level `n`. The generators can fail a draw; a few more tries nearly always land. */
export function writeExercise(family: WorksheetFamily, n: number, voice: string, tries = 8): WorksheetExercise {
  let last: unknown;
  for (let t = 0; t < tries; t++) {
    try {
      if (family === "nyssma") return nyssmaExercise(n, voice === "bass" ? "bass" : "treble");
      if (family === "tmea") return tmeaExercise(n, (TMEA_PARTS as string[]).includes(voice) ? (voice as TmeaPart) : "Soprano");
      if (isCourse(family)) return courseExercise(n, voice);
      return uilExercise(n, voice);
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** The whole set, easiest first. */
export function writeWorksheet(spec: WorksheetSpec): WorksheetExercise[] {
  return levelsFor(spec).map((n) => writeExercise(spec.family, n, spec.voice));
}

/** Is this spec one the families allow? (The page reads it from the URL.) */
export function validSpec(spec: Partial<WorksheetSpec>): spec is WorksheetSpec {
  const f = spec.family && FAMILIES[spec.family];
  return !!f
    && f.levels.some((l) => l.n === spec.level)
    && f.voices.some((v) => v.id === spec.voice)
    && (COUNTS as readonly number[]).includes(spec.count as number)
    && (spec.mode === "top" || spec.mode === "progressive");
}

/**
 * Where a sheet's QR code goes: the practice page set to the level and voice,
 * writing new exercises there (Blaine, 3 December 2026: one code a sheet, not
 * one an exercise). The links /curriculum and class plans already use.
 */
export function practiceHref(family: WorksheetFamily, level: number, voice: string): string {
  if (family === "nyssma") {
    // The clef alone left the line in the treble range on a bass staff: the
    // level places its span from the range's bottom (the Soprano and Bass
    // voices' ranges in readers.ts), unless the visitor reads as a voice of their own.
    const bass = voice === "bass";
    const q = new URLSearchParams({ nyssma: nyssmaVoiceLevels[level - 1].id, clef: bass ? "bass" : "treble", range: bass ? "4-15" : "14-25" });
    return `/sightreading?${q}`;
  }
  if (family === "tmea") {
    const part = (TMEA_PARTS as string[]).includes(voice) ? (voice as TmeaPart) : "Soprano";
    return `/sightreading?${new URLSearchParams({ tmea: tmeaPartLevel(level as 1 | 2 | 3 | 4, part).id })}`;
  }
  if (isCourse(family)) {
    const track = trackById[voice] ?? trackById[FAMILIES[family].defaultVoice];
    const step = track.steps.find((s) => s.number === level) ?? track.steps[track.steps.length - 1];
    return trackHref(step.id, "notes");
  }
  return `/choral-sightreading?${new URLSearchParams({ uil: `UIL ${level}`, voicing: voice })}`;
}
