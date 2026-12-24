/**
 * What makes a Unison line a tune rather than a run of legal notes, and the
 * plan each line is written to. Tests: tests/unit/unison-melody.test.ts.
 * Measured with scripts/measure-musicality.ts; the numbers and where they
 * came from are in docs/claude/unison-and-levels.md (Musical lines).
 *
 * Musical, here, is six things that can be counted:
 *
 *  1. Question and answer. The first phrase stops somewhere open (re, so or
 *     ti, over V); the last one comes home to do.
 *  2. An idea that comes back. A bar returns: as it was, moved up or down (a
 *     sequence), or as its rhythm with new notes.
 *  3. A shape. Each phrase rises to a high point and falls from it, and the
 *     line's top note is a moment, not a place it lives.
 *  4. Motion with a reason. Steps carry on, a leap turns back, ti goes to do,
 *     and the line does not rock between two notes.
 *  5. Harmony under it: chord notes on the strong beats
 *     (unison-progressions.ts, which writes the line).
 *  6. A breath: the long note at the end of a phrase (rhythm-generation.ts).
 *
 * 5 and 6 were there already. This plans 1 to 4: the plan says which bars
 * return and how, `echoRhythm` writes the returning rhythm, `phraseHarmony`
 * gives the question its open ending, the writer leans toward `targetAt` and
 * the bar being echoed, and `tuneCost` picks the best of several lines.
 *
 * Everything is a preference. A returning bar that does not fit is let go,
 * and no exercise fails for want of a tune.
 */
import type { RhythmWithPattern } from "./types";

/**
 * "tune": all of it. "audition": the shape, the question and the answer, but
 * no returning bars, as the past TMEA Area melodies are written (2014-2024:
 * none brings a bar's notes back; they are tests, and new in every bar).
 */
export type Phrasing = "tune" | "audition";

export const phrasingFrom = (v: unknown): Phrasing | undefined => (v === "tune" || v === "audition" ? v : undefined);

/** How a bar brings an earlier one back. */
export interface Echo {
  /** The bar it brings back, from 0. */
  from: number;
  /** Its notes as they were, its shape moved up or down, or its rhythm alone. */
  how: "same" | "sequence" | "rhythm";
}

export interface MelodyPlan {
  phrasing: Phrasing;
  /** Per bar, what it brings back (null: new). */
  echoes: (Echo | null)[];
  /** One per four-bar phrase. */
  phrases: PhraseShape[];
}

/** Where a phrase starts, peaks and ends, as shares of the range (0 the lowest note), and when it peaks (0 to 1). */
export interface PhraseShape {
  start: number;
  peak: number;
  peakAt: number;
  end: number;
}

/** A phrase that is followed by its answer: it ends open. */
export const isQuestion = (phrase: number, phraseCount: number) => phrase % 2 === 0 && phrase < phraseCount - 1;

/** Bars that end a phrase keep their own long note: nothing is written over them. */
const isCadenceBar = (bar: number, measures: number) => bar % 4 === 3 || bar === measures - 1;

// ------------------------------------------------------------------ the plan

type Form = { weight: number; echoes: [bar: number, from: number, how: Echo["how"][]][] };

/**
 * The forms, for eight bars (bars from 0). Which bars return, and to what, as
 * they do most in 677 eight-bar folk tunes: 3 to 1, 5 to 1, 7 to 1, 3 or 5,
 * and 6 to 2. A list of ways is drawn from evenly. About three bars in seven
 * come back in those tunes, and in no two the same way round: more than that,
 * or one form every time, is a formula.
 */
const FORMS: Form[] = [
  // The second phrase starts as the first did, and ends its own way.
  { weight: 3, echoes: [[4, 0, ["same", "same", "sequence"]], [5, 1, ["same", "sequence", "rhythm"]]] },
  // An idea and its sequence, then another and its own.
  { weight: 3, echoes: [[2, 0, ["sequence"]], [6, 4, ["sequence", "rhythm"]]] },
  // Said twice, then carried on.
  { weight: 2, echoes: [[1, 0, ["sequence"]], [5, 4, ["sequence"]]] },
  // The opening comes back at the end of each thought.
  { weight: 2, echoes: [[2, 0, ["same", "sequence"]], [6, 0, ["same", "sequence", "rhythm"]]] },
  // The answer has the question's rhythm.
  { weight: 1, echoes: [[4, 0, ["sequence", "rhythm"]], [5, 1, ["rhythm"]], [6, 2, ["rhythm", "sequence"]]] },
  // One idea, once in each phrase.
  { weight: 2, echoes: [[4, 0, ["same", "sequence"]], [6, 2, ["rhythm"]]] },
];
const FOUR_BARS: Form[] = [
  { weight: 2, echoes: [[2, 0, ["sequence", "rhythm"]]] },
  { weight: 2, echoes: [[1, 0, ["sequence"]]] },
  { weight: 1, echoes: [] },
];

const drawWeighted = <T extends { weight: number }>(items: T[], random: () => number): T => {
  let r = random() * items.reduce((a, x) => a + x.weight, 0);
  for (const x of items) if ((r -= x.weight) <= 0) return x;
  return items[items.length - 1];
};

const between = (lo: number, hi: number, random: () => number) => lo + (hi - lo) * random();

/** A plan for `measures` bars: which come back, and the shape of each phrase. */
export function planMelody(measures: number, phrasing: Phrasing, random: () => number = Math.random): MelodyPlan {
  const echoes: (Echo | null)[] = Array.from({ length: measures }, () => null);
  const lay = (form: Form, at: number) => {
    for (const [bar, from, hows] of form.echoes) {
      const b = at + bar;
      if (b < measures && !isCadenceBar(b, measures)) echoes[b] = { from: at + from, how: hows[Math.floor(random() * hows.length)] };
    }
  };
  if (phrasing === "tune") {
    if (measures <= 6) lay(drawWeighted(FOUR_BARS, random), 0);
    else for (let at = 0; at < measures; at += 8) {
      // Past eight bars, the later half opens as the whole piece did.
      if (at > 0) for (const b of [0, 1]) if (at + b < measures && !isCadenceBar(at + b, measures)) echoes[at + b] = { from: b, how: "same" };
      const form = drawWeighted(FORMS, random);
      lay(at > 0 ? { ...form, echoes: form.echoes.filter(([bar]) => bar > 1) } : form, at);
    }
  }
  const phraseCount = Math.max(1, Math.ceil(measures / 4));
  const phrases = Array.from({ length: phraseCount }, (_, p): PhraseShape => {
    const question = isQuestion(p, phraseCount);
    const falling = random() < 0.2;
    return {
      start: falling ? between(0.6, 0.85, random) : between(0.05, 0.45, random),
      // The answer climbs as high as the question or higher (79% of the folk tunes).
      peak: question ? between(0.6, 0.9, random) : between(0.75, 1, random),
      peakAt: falling ? between(0.05, 0.2, random) : between(0.35, 0.65, random),
      end: question ? between(0.15, 0.5, random) : 0,
    };
  });
  return { phrasing, echoes, phrases };
}

/** The height a phrase wants `x` of the way through it (both 0 to 1); `home` is the height of the do it ends on. */
export function targetAt(shape: PhraseShape, x: number, home: number | null): number {
  const end = home ?? shape.end;
  if (x <= shape.peakAt) return shape.start + (shape.peak - shape.start) * (x / Math.max(0.01, shape.peakAt));
  return shape.peak + (end - shape.peak) * ((x - shape.peakAt) / Math.max(0.01, 1 - shape.peakAt));
}

// ------------------------------------------------------------------ the rhythm

/** The slots of each bar, or null for a bar a note runs into or out of. */
function barSlots(rhythm: readonly RhythmWithPattern[], barUnits: number, measures: number): (number[] | null)[] {
  const bars: number[][] = Array.from({ length: measures }, () => []);
  const torn = new Set<number>();
  let at = 0;
  rhythm.forEach((r, k) => {
    const bar = Math.floor(at / barUnits);
    const last = Math.floor((at + r.totalValue - 1) / barUnits);
    bars[bar]?.push(k);
    if (last !== bar) for (let b = bar; b <= last; b++) torn.add(b);
    at += r.totalValue;
  });
  return bars.map((b, i) => (torn.has(i) || !b.length ? null : b));
}

/**
 * The rhythm with the plan's bars brought back, and the plan with the bars
 * that could not be let go. A bar stays its own when a note is held into or
 * out of either bar, when it has the only one of a figure (a figure chosen
 * is there to be read), when a rest would land in the middle of a phrase
 * that had none, or when a sixteenth would run into anything but a beat note.
 */
export function echoRhythm(
  rhythm: RhythmWithPattern[],
  plan: MelodyPlan,
  barUnits: number,
  beatUnits: number,
): { rhythm: RhythmWithPattern[]; plan: MelodyPlan } {
  const measures = plan.echoes.length;
  const slots = barSlots(rhythm, barUnits, measures);
  const bars = slots.map((b) => b?.map((k) => rhythm[k]) ?? null);
  if (bars.every((b) => b === null)) return { rhythm, plan: { ...plan, echoes: plan.echoes.map(() => null) } };
  const beatNote = (r: RhythmWithPattern | undefined) => !r || (!r.rest && r.totalValue >= beatUnits);
  const sixteenth = (r: RhythmWithPattern | undefined) => !!r && !r.rest && r.totalValue <= 2;
  const fitsAfter = (a: RhythmWithPattern | undefined, b: RhythmWithPattern | undefined) => !sixteenth(a) || beatNote(b);
  const echoes = plan.echoes.map((e) => e && { ...e });
  for (let b = 0; b < measures; b++) {
    const e = echoes[b];
    if (!e) continue;
    const from = bars[e.from];
    const own = bars[b];
    const names = (bar: RhythmWithPattern[] | null) => new Set((bar ?? []).map((r) => r.name));
    // A torn bar's figures count as heard elsewhere only through whole bars, which errs toward keeping.
    const elsewhere = new Set(bars.flatMap((bar, i) => (i === b ? [] : [...names(bar)])));
    const ok =
      from && own &&
      [...names(own)].every((n) => elsewhere.has(n)) &&
      (!from.some((r) => r.rest) || own.some((r) => r.rest)) &&
      fitsAfter(bars[b - 1]?.at(-1), from[0]) &&
      fitsAfter(from.at(-1), bars[b + 1]?.[0]);
    if (ok) bars[b] = from.map((r) => ({ ...r }));
    else echoes[b] = null;
  }
  // Torn bars keep their slots as they were; whole bars are written from `bars`.
  const out: RhythmWithPattern[] = [];
  let at = 0;
  rhythm.forEach((r) => {
    const bar = Math.floor(at / barUnits);
    if (slots[bar] === null || bar >= measures) out.push(r);
    else if (at % barUnits === 0) out.push(...bars[bar]!);
    at += r.totalValue;
  });
  return { rhythm: out, plan: { ...plan, echoes } };
}

/** The plan with only the returns this rhythm really has, after something else has changed a bar of it. */
export function trueEchoes(plan: MelodyPlan, rhythm: readonly RhythmWithPattern[], barUnits: number): MelodyPlan {
  const slots = barSlots(rhythm, barUnits, plan.echoes.length);
  const written = (b: number) => slots[b]?.map((k) => `${rhythm[k].rest ? "z" : ""}${rhythm[k].totalValue}`).join(" ");
  return { ...plan, echoes: plan.echoes.map((e, b) => (e && written(b) !== undefined && written(b) === written(e.from) ? e : null)) };
}

// ------------------------------------------------------------------ the harmony

type Bar = string[];
/** A question stops on V this often; else on home's chord, the line left on mi or so (26% of the folk tunes stop on mi). */
const OPEN_ON_V = 0.75;
/**
 * Phrases that open alike and end apart: the question stops open, on V most
 * often, and the answer comes home. Chord names as chords.ts has them; minor is the natural
 * minor's, as in PROGRESSIONS.
 */
const HARMONY: Record<"major" | "minor", { openings: Bar[][]; question: Bar[]; answer: Bar[] }> = {
  major: {
    openings: [[["1"], ["4"]], [["1"], ["6"]], [["1"], ["1"]], [["1"], ["5"]], [["1"], ["2"]], [["1"], ["1", "4"]]],
    question: [["1"], ["4"], ["2"], ["6"]],
    answer: [["5"], ["4", "5"], ["2", "5"], ["1", "5"]],
  },
  minor: {
    openings: [[["1"], ["4"]], [["1"], ["6"]], [["1"], ["1"]], [["1"], ["7"]]],
    question: [["1"], ["4"], ["6"]],
    answer: [["5"], ["4", "5"], ["7"], ["6", "7"]],
  },
};

/**
 * The four bars of each phrase, or null when the notes chosen cannot sing
 * them (`fits`, per chord). A phrase whose opening returns keeps its chords.
 */
export function phraseHarmony(
  plan: MelodyPlan,
  minor: boolean,
  fits: (chord: string) => boolean,
  random: () => number = Math.random,
): Bar[][] | null {
  const h = HARMONY[minor ? "minor" : "major"];
  const can = (bars: Bar[]) => bars.filter((b) => b.every(fits));
  const openings = h.openings.filter((o) => o.flat().every(fits));
  const question = can(h.question);
  const answer = can(h.answer);
  if (!openings.length || !answer.length || !fits("1")) return null;
  const pick = <T,>(a: T[]): T => a[Math.floor(random() * a.length)];
  const count = plan.phrases.length;
  const drawn: Bar[][] = [];
  for (let p = 0; p < count; p++) {
    const back = plan.echoes[p * 4];
    const opening = back && p > 0 && back.how !== "rhythm" ? drawn[Math.floor(back.from / 4)].slice(0, 2) : pick(openings);
    const open: Bar = fits("5") && random() < OPEN_ON_V ? ["5"] : ["1"];
    if (isQuestion(p, count) && question.length) {
      // Not the chord just heard, unless it is home.
      const last = opening[1].at(-1);
      const next = (open[0] === "1" ? answer : question).filter((q) => q[0] === "1" || q[0] !== last);
      drawn.push([...opening, pick(next.length ? next : question), open]);
    } else {
      drawn.push([...opening, pick(answer), ["1"]]);
    }
  }
  return drawn;
}

// ------------------------------------------------------------------ the judge

export interface SungNote {
  pitch: number;
  /** 0-based scale degree, 0 to 6. */
  degree: number;
  bar: number;
  /** Held on the pitch before by the figure it is in (an eighth pair on one pitch). */
  held: boolean;
}

/**
 * How far a line is from a tune, for choosing between lines over one rhythm:
 * 0 is best. Each term is one of the six things above, plus the notes chosen
 * that it left out (an exercise on la should have a la in it). `leaps`: the
 * share of moves asked for that are a 4th or more, so a level that tests them
 * is not smoothed into an easier one.
 */
export function tuneCost(line: SungNote[], plan: MelodyPlan, selected: ReadonlySet<number>, rangeSpan: number, leaps = 0): number {
  if (line.length < 2) return 0;
  const pitches = line.map((n) => n.pitch);
  const moves = line.slice(1).map((n, k) => ({ by: n.pitch - line[k].pitch, held: n.held, k }));
  let cost = 0;

  // 4. Marking time and rocking.
  const free = moves.filter((m) => !m.held);
  cost += 6 * Math.max(0, free.filter((m) => m.by === 0).length / Math.max(1, free.length) - (plan.phrasing === "audition" ? 0.02 : 0.12));
  let rock = 0;
  for (let k = 2; k < line.length; k++) if (pitches[k] === pitches[k - 2] && pitches[k] !== pitches[k - 1]) rock++;
  cost += 5 * Math.max(0, rock / moves.length - 0.08);
  cost += 8 * Math.max(0, leaps - free.filter((m) => Math.abs(m.by) >= 3).length / Math.max(1, free.length));
  // A leap turned back; ti up to do.
  const going = free.filter((m) => m.by !== 0);
  for (let k = 0; k < going.length - 1; k++) {
    if (Math.abs(going[k].by) >= 3 && Math.sign(going[k + 1].by) === Math.sign(going[k].by)) cost += Math.abs(going[k + 1].by) >= 3 ? 1.2 : 0.4;
  }
  for (let k = 0; k < line.length - 1; k++) {
    if (line[k].degree === 6 && Math.abs(pitches[k + 1] - pitches[k]) > 1) cost += 0.5;
  }

  // 3. One high point, and phrases that rise and fall.
  const top = Math.max(...pitches);
  const visits = pitches.filter((p, k) => p === top && pitches[k - 1] !== top).length;
  const returning = plan.echoes.some((e) => e?.how === "same") ? 1 : 0;
  cost += 0.6 * Math.max(0, visits - 2 - returning);
  if (top - Math.min(...pitches) < Math.min(4, rangeSpan * 0.6)) cost += 1.5;
  const count = plan.phrases.length;
  for (let p = 0; p < count; p++) {
    const phrase = line.filter((n) => Math.floor(n.bar / 4) === p || (p === count - 1 && Math.floor(n.bar / 4) > p));
    if (phrase.length < 4) continue;
    const mean = (a: SungNote[]) => a.reduce((x, n) => x + n.pitch, 0) / Math.max(1, a.length);
    const q = Math.max(1, Math.floor(phrase.length / 4));
    const middle = mean(phrase.slice(q, phrase.length - q));
    if (middle <= mean(phrase.slice(0, q))) cost += 0.3;
    if (middle <= mean(phrase.slice(-q))) cost += 0.4;
    // 1. The question left open.
    if (isQuestion(p, count) && phrase.at(-1)!.degree === 0) cost += 1.5;
  }
  // 1. The answer closed by step.
  if (Math.abs(moves.at(-1)!.by) !== 1) cost += 1;

  // 2. What comes back, recognisably.
  plan.echoes.forEach((e, b) => {
    if (!e || e.how === "rhythm") return;
    const at = (bar: number) => line.filter((n) => n.bar === bar).map((n) => n.pitch);
    const now = at(b);
    const then = at(e.from);
    if (now.length !== then.length || now.length < 2) return;
    let match = 0;
    for (let k = 1; k < now.length; k++) {
      const a = now[k] - now[k - 1];
      const c = then[k] - then[k - 1];
      match += a === c ? 1 : Math.sign(a) === Math.sign(c) ? 0.7 : 0;
    }
    cost += 1.5 * (1 - match / (now.length - 1));
    if (e.how === "same") cost += now.filter((v, k) => v !== then[k]).length / now.length;
    // A sequence moves: standing still is a repeat.
    else if (now[0] === then[0]) cost += 0.5;
  });

  // Every note chosen has a part.
  const sung = new Set(line.map((n) => n.degree));
  for (const d of selected) if (!sung.has(d)) cost += 1.2;
  return cost;
}
