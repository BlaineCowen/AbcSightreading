/**
 * How much are Unison lines like tunes? Counts, over RUNS exercises a kind,
 * the things src/lib/unison-melody.ts calls musical, with the phrasing the
 * page sends and without it, beside real melodies. A report, not a gate: it
 * always exits 0. The gate is tests/unit/unison-melody.test.ts.
 *   bun run scripts/measure-musicality.ts     (RUNS=200; SHOW=3 prints lines in solfège)
 *
 * FOLK is 338 eight-bar major folk tunes and TMEA the 12 past Area melodies
 * (2014-2024), counted the same way in December 2026. Only the counts are
 * kept: the folk collection (Essen, through music21) is for non-commercial
 * use, so none of it is in this project.
 */
import { createNewSr } from "../src/lib/generateUnison";
import { selectableRhythms } from "../src/lib/selectable-rhythms";
import { timeSignatureFor } from "../src/lib/meter";
import { unisonProportions } from "../src/lib/line-proportions";
import { DEFAULT_SKIP_SETTINGS, PAGE_DEFAULT_LAND_ON, policyFor } from "../src/lib/skip-settings";
import { tmeaGenerationParams, tmeaPartLevel } from "../src/lib/tmea-presets";
import { nyssmaGenerationParams, nyssmaVoiceLevels } from "../src/lib/nyssma-presets";

const RUNS = Number(process.env.RUNS ?? 200);
const SHOW = Number(process.env.SHOW ?? 0);

const REFERENCE: Record<string, { FOLK: number; TMEA: number }> = {
  "bar rhythm heard before": { FOLK: 0.44, TMEA: 0.18 },
  "bars 5-6 rhythm = 1-2": { FOLK: 0.25, TMEA: 0 },
  "bar 4 ends open (re so ti)": { FOLK: 0.57, TMEA: 0.75 },
  "ends on do": { FOLK: 1, TMEA: 0.67 },
  "phrase is an arch": { FOLK: 0.32, TMEA: 0.46 },
  "times the top note comes": { FOLK: 1.69, TMEA: 1.75 },
  "rocking (mi re mi)": { FOLK: 0.1, TMEA: 0.1 },
  "repeated notes": { FOLK: 0.24, TMEA: 0.01 },
  "steps": { FOLK: 0.45, TMEA: 0.45 },
  "a 4th or more": { FOLK: 0.12, TMEA: 0.25 },
  "a leap turns back": { FOLK: 0.51, TMEA: 0.79 },
};

interface Note { at: number; length: number; pitch: number | null; degree: number }
interface Line { bar: number; notes: Note[] }

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

function free(degrees: number[], rhythms: string[], maxSkip: number): any {
  const meter = pick(["4/4", "4/4", "3/4"]);
  return {
    bpm: 60, tempo: 60, clef: "treble", selectedClef: "treble",
    timeSig: timeSignatureFor(meter), selectedTimeSignature: meter, measures: 8,
    maxSkip: policyFor(maxSkip, { ...DEFAULT_SKIP_SETTINGS, landOn: [...PAGE_DEFAULT_LAND_ON] }),
    range: { min: 14, max: 22 },
    rhythms: selectableRhythms.filter((r) => rhythms.includes(r.name)), selectedRhythms: rhythms,
    scaleDegrees: degrees, selectedSharpDegrees: [], selectedFlatDegrees: [], key: "C",
    showSolfege: true, lyricSystem: "movable", rhythmOnly: false, showRhythmSyllables: true, syllableSystemId: "kodaly",
    allowTiesAcrossBarline: false, progressions: maxSkip > 1, maxEighthSkip: 99, maxSixteenthSkip: 99, accidentalsFollowStep: true,
    ...unisonProportions({ source: "free", selected: rhythms, rhythmOnly: false, exactSkips: false }),
    partsObject: { numofParts: 1, parts: { Unison: { order: 0, smallName: "U" } } },
  };
}

const KINDS: Record<string, () => any> = {
  "all notes, skips": () => free([1, 2, 3, 4, 5, 6, 7], ["quarter", "half", "eighthEighth", "dotQuarterEighth"], 4),
  "do to so, steps": () => free([1, 2, 3, 4, 5], ["quarter", "half", "eighthEighth"], 1),
  "TMEA IV Soprano": () => tmeaGenerationParams(tmeaPartLevel(4, "Soprano"), { key: "F", meter: pick(["4/4", "4/4", "3/4"]) }),
  "NYSSMA IV": () => {
    const l = nyssmaVoiceLevels[3];
    return nyssmaGenerationParams(l, { key: pick(l.keys.filter((k) => !k.endsWith("m"))), meter: pick(l.meters), clef: "treble", anchor: 14 } as any);
  },
};

function write(params: any): Line | null {
  const saved = { log: console.log, warn: console.warn, error: console.error };
  const quiet = () => {};
  Object.assign(console, { log: quiet, warn: quiet, error: quiet });
  try {
    const sr: any = createNewSr(params);
    let at = 0;
    const notes = sr[2].partsObject.parts.Unison.chordNoteObject.map((n: any): Note => {
      const note = { at, length: n.noteLength, pitch: n.rhythm?.rest ? null : n.pitchValue, degree: ((n.degree % 7) + 7) % 7 };
      at += n.noteLength;
      return note;
    });
    return { bar: params.timeSig.tsPerMeasure, notes };
  } catch {
    return null;
  } finally {
    Object.assign(console, saved);
  }
}

function counts({ bar, notes }: Line): Record<string, number | null> {
  const sung = notes.filter((n): n is Note & { pitch: number } => n.pitch !== null);
  const p = sung.map((n) => n.pitch);
  const moves = p.slice(1).map((x, i) => x - p[i]);
  const share = (n: number, of: number) => (of ? n / of : null);
  const rhythmOf = (b: number) =>
    notes.filter((n) => Math.floor(n.at / bar) === b).map((n) => `${n.at % bar}:${n.length}${n.pitch === null ? "z" : ""}`).join(" ");
  const rhythms = Array.from({ length: 8 }, (_, b) => rhythmOf(b));
  const top = Math.max(...p);
  const fourth = sung.filter((n) => n.at < 4 * bar).at(-1);
  const arches = [0, 4].map((first) => {
    const mean = (from: number, to: number) => {
      const some = sung.filter((n) => n.at >= (first + from) * bar && n.at < (first + to) * bar);
      return some.reduce((a, n) => a + n.pitch * n.length, 0) / some.reduce((a, n) => a + n.length, 0);
    };
    return mean(1, 3) > mean(0, 1) && mean(1, 3) > mean(3, 4) ? 1 : 0;
  });
  const leaps = moves.slice(0, -1).map((m, i) => [m, moves[i + 1]]).filter(([m]) => Math.abs(m) >= 3);
  return {
    "bar rhythm heard before": rhythms.filter((r, i) => i && rhythms.indexOf(r) < i).length / 7,
    "bars 5-6 rhythm = 1-2": rhythms[4] === rhythms[0] && rhythms[5] === rhythms[1] ? 1 : 0,
    "bar 4 ends open (re so ti)": fourth ? Number([1, 4, 6].includes(fourth.degree)) : null,
    "ends on do": Number(sung.at(-1)!.degree === 0),
    "phrase is an arch": (arches[0] + arches[1]) / 2,
    "times the top note comes": p.filter((x, i) => x === top && p[i - 1] !== top).length,
    "rocking (mi re mi)": share(p.filter((x, i) => i > 1 && x === p[i - 2] && x !== p[i - 1]).length, moves.length),
    "repeated notes": share(moves.filter((m) => m === 0).length, moves.length),
    "steps": share(moves.filter((m) => Math.abs(m) === 1).length, moves.length),
    "a 4th or more": share(moves.filter((m) => Math.abs(m) >= 3).length, moves.length),
    "a leap turns back": share(leaps.filter(([a, b]) => Math.sign(b) === -Math.sign(a)).length, leaps.length),
  };
}

const SOLFEGE = ["do", "re", "mi", "fa", "so", "la", "ti"];
const inWords = ({ bar, notes }: Line) => {
  const bars: string[][] = [];
  for (const n of notes) (bars[Math.floor(n.at / bar)] ??= []).push(n.pitch === null ? "z" : SOLFEGE[n.degree]);
  return bars.map((b) => (b ?? []).join(" ")).join(" | ");
};

for (const [name, params] of Object.entries(KINDS)) {
  const [without, withIt] = [{ phrasing: undefined }, {}].map((extra) => {
    const lines = Array.from({ length: RUNS }, () => write({ ...params(), ...extra })).filter((l) => l !== null);
    const all = lines.map(counts);
    const mean = (key: string) => {
      const v = all.map((c) => c[key]).filter((x) => x !== null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
    };
    return { lines, mean };
  });
  console.log(`\n${name} (${without.lines.length} and ${withIt.lines.length} of ${RUNS} written)`);
  console.log(`${"".padEnd(30)}${["without", "with", "folk", "TMEA past"].map((h) => h.padStart(11)).join("")}`);
  for (const [key, ref] of Object.entries(REFERENCE)) {
    const row = [without.mean(key), withIt.mean(key), ref.FOLK, ref.TMEA].map((v) => (Number.isNaN(v) ? "-" : v.toFixed(2)).padStart(11));
    console.log(`${key.padEnd(30)}${row.join("")}`);
  }
  for (const l of withIt.lines.slice(0, SHOW)) console.log(`  ${inWords(l)}`);
}
