import { describe, expect, test } from "bun:test";
import { createNewSr } from "../../src/lib/generateUnison";
import { cleanProportionParams, unisonProportions } from "../../src/lib/line-proportions";
import { timeSignatureFor } from "../../src/lib/meter";
import { selectableRhythms, selectableRhythmsFor } from "../../src/lib/selectable-rhythms";
import { tmeaGenerationParams, tmeaPartLevel } from "../../src/lib/tmea-presets";
import type { RhythmWithPattern } from "../../src/lib/types";
import { echoRhythm, phraseHarmony, phrasingFrom, planMelody, trueEchoes, tuneCost, type MelodyPlan, type SungNote } from "../../src/lib/unison-melody";

/** What unison-melody.ts calls musical, first piece by piece, then as rates over whole lines (set well below what is measured). */

const note = (totalValue: number, name = `n${totalValue}`, rest = false) => ({ totalValue, name, rest }) as unknown as RhythmWithPattern;
const plan = (echoes: MelodyPlan["echoes"]): MelodyPlan => ({
  phrasing: "tune",
  echoes,
  phrases: Array.from({ length: Math.ceil(echoes.length / 4) }, () => ({ start: 0.2, peak: 0.9, peakAt: 0.5, end: 0 })),
});
const bars = (rhythm: RhythmWithPattern[], barUnits = 32) => {
  const out: string[] = [];
  let at = 0;
  for (const r of rhythm) {
    const b = Math.floor(at / barUnits);
    out[b] = `${out[b] ?? ""} ${r.rest ? "z" : ""}${r.totalValue}`.trim();
    at += r.totalValue;
  }
  return out;
};

describe("the plan", () => {
  test("a phrase's last bar is never a returning one, and a bar only brings back an earlier one", () => {
    for (const measures of [1, 2, 4, 6, 8, 12, 16]) {
      for (let i = 0; i < 200; i++) {
        const p = planMelody(measures, "tune");
        expect(p.echoes).toHaveLength(measures);
        p.echoes.forEach((e, b) => {
          if (!e) return;
          expect(e.from).toBeLessThan(b);
          expect(b % 4).not.toBe(3);
          expect(b).not.toBe(measures - 1);
        });
      }
    }
  });

  test("an audition brings nothing back", () => {
    for (let i = 0; i < 50; i++) expect(planMelody(8, "audition").echoes.every((e) => e === null)).toBe(true);
  });

  test("a question stops on V or home, and the last phrase always comes home", () => {
    for (const minor of [false, true]) {
      for (let i = 0; i < 100; i++) {
        const h = phraseHarmony(planMelody(8, "tune"), minor, () => true)!;
        expect(h).toHaveLength(2);
        expect(["5", "1"]).toContain(h[0][3][0]);
        expect(h[1][3]).toEqual(["1"]);
      }
    }
    expect(phraseHarmony(planMelody(8, "tune"), false, () => false)).toBeNull();
  });
});

describe("the returning rhythm", () => {
  const written = [note(8), note(8), note(16), note(16), note(8), note(8), note(8), note(8), note(16), note(32)];

  test("a bar is written as the bar it brings back, and the length stays", () => {
    const { rhythm, plan: kept } = echoRhythm(written, plan([null, null, { from: 0, how: "same" }, null]), 32, 8);
    expect(bars(rhythm)).toEqual(["8 8 16", "16 8 8", "8 8 16", "32"]);
    expect(kept.echoes[2]).not.toBeNull();
  });

  test("the only one of a figure stays where it is", () => {
    const only = [...written.slice(0, 6), note(16, "only"), note(16), note(32)];
    const { rhythm, plan: kept } = echoRhythm(only, plan([null, null, { from: 0, how: "same" }, null]), 32, 8);
    expect(bars(rhythm)[2]).toBe("16 16");
    expect(kept.echoes[2]).toBeNull();
  });

  test("a bar a note is held into is left alone", () => {
    const tied = [note(8), note(8), note(16), note(16), note(8), note(16), note(8), note(16), note(32)];
    const { rhythm, plan: kept } = echoRhythm(tied, plan([null, null, { from: 0, how: "same" }, null]), 32, 8);
    expect(rhythm.map((r) => r.totalValue)).toEqual(tied.map((r) => r.totalValue));
    expect(kept.echoes[2]).toBeNull();
  });

  test("no rest is brought into the middle of a phrase that had none", () => {
    const rests = [note(8), note(8), note(8), note(8, "z8", true), ...written.slice(3)];
    const { rhythm } = echoRhythm(rests, plan([null, null, { from: 0, how: "same" }, null]), 32, 8);
    expect(bars(rhythm)[2]).toBe("8 8 16");
  });

  test("trueEchoes lets go of a return whose bar has since changed", () => {
    const p = plan([null, null, { from: 0, how: "same" }, null]);
    expect(trueEchoes(p, written, 32).echoes[2]).not.toBeNull();
    const changed = [...written.slice(0, 6), note(16), note(16), note(32)];
    expect(trueEchoes(p, changed, 32).echoes[2]).toBeNull();
  });
});

describe("the judge", () => {
  const line = (pitches: number[]): SungNote[] =>
    pitches.map((pitch, k) => ({ pitch, degree: ((pitch % 7) + 7) % 7, bar: Math.floor(k / 4), held: false }));
  const cost = (pitches: number[]) => tuneCost(line(pitches), plan(Array(8).fill(null)), new Set(), 8);

  test("a line that rises, stops open and comes home beats one that rocks and one that stays", () => {
    const tune = [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 2, 3, 2, 0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 4, 2, 3, 2, 1, 0];
    const rocking = Array.from({ length: 32 }, (_, k) => (k % 2 ? 1 : 0));
    const staying = tune.map((x, k) => (k % 4 ? 2 : x));
    expect(cost(tune)).toBeLessThan(cost(rocking));
    expect(cost(tune)).toBeLessThan(cost(staying));
  });

  test("a level that asks for leaps is not judged better for having none", () => {
    const l = line([0, 1, 2, 3, 4, 3, 2, 1, 0]);
    const p = plan([null, null, null]);
    expect(tuneCost(l, p, new Set(), 8, 0.25)).toBeGreaterThan(tuneCost(l, p, new Set(), 8));
  });

  test("leaving out a note that was chosen costs", () => {
    const l = line([0, 1, 2, 1, 0]);
    const p = plan([null, null]);
    expect(tuneCost(l, p, new Set([0, 1, 2, 5]), 8)).toBeGreaterThan(tuneCost(l, p, new Set([0, 1, 2]), 8));
  });
});

describe("what the page sends", () => {
  const send = (source: any, rhythmOnly = false) => unisonProportions({ source, selected: ["quarter"], rhythmOnly, exactSkips: false }).phrasing;
  test("tunes everywhere but TMEA (an audition) and rhythm only (nothing to phrase)", () => {
    expect(send("free")).toBe("tune");
    expect(send("ladder")).toBe("tune");
    expect(send("tmea")).toBe("audition");
    expect(send("free", true)).toBeUndefined();
  });
  test("anything else sent to the server is dropped", () => {
    expect(phrasingFrom("nonsense")).toBeUndefined();
    const cleaned = (phrasing: unknown) => {
      const params: Record<string, any> = { phrasing };
      cleanProportionParams(params);
      return params.phrasing;
    };
    expect(cleaned("nonsense")).toBeUndefined();
    expect(cleaned("tune")).toBe("tune");
  });
});

// ------------------------------------------------------------------ whole lines

interface Opts { meter?: string; measures?: number; degrees?: number[]; maxSkip?: number; key?: string; rhythms?: string[]; sharps?: number[]; phrasing?: string }
function write(o: Opts = {}) {
  const meter = o.meter ?? "4/4";
  const figures = meter === "6/8" ? selectableRhythmsFor("compound" as any) : selectableRhythms;
  const names = o.rhythms ?? ["quarter", "half", "eighthEighth"];
  const saved = { log: console.log, warn: console.warn, error: console.error };
  const quiet = () => {};
  Object.assign(console, { log: quiet, warn: quiet, error: quiet });
  try {
    const timeSig = timeSignatureFor(meter);
    const maxSkip = o.maxSkip ?? 4;
    const result: any = createNewSr({
      bpm: 60, tempo: 60, clef: "treble", selectedClef: "treble", timeSig, selectedTimeSignature: meter,
      measures: o.measures ?? 8, maxSkip, range: { min: 14, max: 22 },
      rhythms: figures.filter((r) => names.includes(r.name)), selectedRhythms: names,
      scaleDegrees: o.degrees ?? [1, 2, 3, 4, 5, 6, 7], selectedSharpDegrees: o.sharps ?? [], selectedFlatDegrees: [], key: o.key ?? "C",
      showSolfege: true, lyricSystem: "movable", rhythmOnly: false, showRhythmSyllables: true, syllableSystemId: "kodaly",
      progressions: maxSkip > 1, accidentalsFollowStep: true, beatFlow: true, phrasing: o.phrasing ?? "tune",
      partsObject: { numofParts: 1, parts: { Unison: { order: 0, smallName: "U" } } },
    } as any);
    let at = 0;
    return result[2].partsObject.parts.Unison.chordNoteObject.map((n: any) => {
      const bar = Math.floor(at / timeSig.tsPerMeasure);
      at += n.noteLength;
      return { bar, length: n.noteLength, rest: !!n.rhythm?.rest, pitch: n.pitchValue, degree: ((n.degree % 7) + 7) % 7, end: at / timeSig.tsPerMeasure };
    }) as { bar: number; length: number; rest: boolean; pitch: number; degree: number; end: number }[];
  } finally {
    Object.assign(console, saved);
  }
}
const rhythmOf = (l: ReturnType<typeof write>, b: number) => l.filter((n) => n.bar === b).map((n) => (n.rest ? "z" : "") + n.length).join(" ");
const rate = (runs: number, f: () => boolean) => Array.from({ length: runs }, f).filter(Boolean).length / runs;

describe("lines written as tunes", () => {
  test("the first phrase stops open and the last comes home (measured: 90% and 100%)", () => {
    const lines = Array.from({ length: 150 }, () => write());
    const sung = (l: (typeof lines)[number], upTo: number) => l.filter((n) => !n.rest && n.bar < upTo).at(-1)!;
    expect(lines.filter((l) => [1, 4, 6].includes(sung(l, 4).degree)).length / 150).toBeGreaterThan(0.7);
    expect(lines.filter((l) => sung(l, 8).degree === 0).length / 150).toBeGreaterThan(0.95);
  });

  test("an idea comes back, and not in every exercise the same way", () => {
    const lines = Array.from({ length: 150 }, () => write());
    const returns = lines.map((l) => {
      const r = Array.from({ length: 8 }, (_, b) => rhythmOf(l, b));
      return r.filter((x, i) => i > 0 && r.indexOf(x) < i).length / 7;
    });
    const mean = returns.reduce((a, b) => a + b, 0) / 150;
    expect(mean).toBeGreaterThan(0.25);
    expect(mean).toBeLessThan(0.65);
  });

  test("a line by step does not rock between two notes (it was half the line)", () => {
    let rock = 0, moves = 0;
    for (let i = 0; i < 100; i++) {
      const p = write({ degrees: [1, 2, 3, 4, 5], maxSkip: 1 }).filter((n) => !n.rest).map((n) => n.pitch);
      rock += p.filter((x, k) => k > 1 && x === p[k - 2] && x !== p[k - 1]).length;
      moves += p.length - 1;
      for (let k = 1; k < p.length; k++) expect(Math.abs(p[k] - p[k - 1])).toBeLessThanOrEqual(1);
    }
    expect(rock / moves).toBeLessThan(0.32);
  });

  test("TMEA lines keep the audition's leaps (measured: a fifth of moves; the past melodies, a quarter)", () => {
    const level = tmeaPartLevel(4, "Soprano");
    const saved = { log: console.log, warn: console.warn, error: console.error };
    const quiet = () => {};
    Object.assign(console, { log: quiet, warn: quiet, error: quiet });
    let leaps = 0, moves = 0;
    try {
      for (let i = 0; i < 60; i++) {
        const sr: any = createNewSr(tmeaGenerationParams(level, { key: "F", meter: "4/4" }) as any);
        const p = sr[2].partsObject.parts.Unison.chordNoteObject.filter((n: any) => !n.rhythm?.rest).map((n: any) => n.pitchValue);
        for (let k = 1; k < p.length; k++) if (Math.abs(p[k] - p[k - 1]) >= 3) leaps++;
        moves += p.length - 1;
      }
    } finally {
      Object.assign(console, saved);
    }
    expect(leaps / moves).toBeGreaterThan(0.15);
  });

  test("every shape of exercise is still written, full length", () => {
    const shapes: Opts[] = [
      { measures: 2 }, { measures: 4 }, { measures: 12 }, { measures: 16 },
      { meter: "3/4", rhythms: ["quarter", "half", "eighthEighth"] }, { meter: "2/4" },
      { meter: "6/8", rhythms: selectableRhythmsFor("compound" as any).slice(0, 4).map((r) => r.name) },
      { key: "Am" }, { key: "Dm", maxSkip: 1 }, { degrees: [1, 3, 5] }, { degrees: [1, 2, 3] }, { sharps: [4] },
    ];
    for (const o of shapes) {
      for (let i = 0; i < 12; i++) expect(write(o).at(-1)!.end).toBe(o.measures ?? 8);
    }
  });
});
