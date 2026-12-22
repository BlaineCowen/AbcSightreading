import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { BAR_BEATS, CELLS, CELL_NAMES, TWO_PRESETS, exerciseAbc, gradeExercise, handWindowMs, makeBar, makeExercise, onsetsOf, playable, type CellName } from "../../src/lib/games/two-hands";

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
};
const somePool = fc.subarray(CELL_NAMES, { minLength: 1 }).filter((p) => playable(p as CellName[])) as fc.Arbitrary<CellName[]>;

describe("two hands: the bars", () => {
  test("property: any chosen cells fill each bar exactly, using only those cells while they fit", () => {
    fc.assert(
      fc.property(somePool, fc.integer(), (pool, seed) => {
        const b = makeBar(pool, seeded(seed));
        const beats = b.cells.reduce((a, c) => a + CELLS[c].beats, 0);
        const sorted = b.onsets.every((o, i) => o >= 0 && o < BAR_BEATS && (i === 0 || o > b.onsets[i - 1]!));
        // Only "q" stands in, and only when nothing chosen fits what is left of the bar.
        return beats === BAR_BEATS && sorted && b.cells.every((c) => pool.includes(c) || c === "q");
      })
    );
  });
  test("one hand all halves, the other all eighths", () => {
    const ex = makeExercise(["half"], ["ee"], 8, seeded(3));
    expect(ex.right.every((b) => b.abc === "B8 B8")).toBe(true);
    expect(ex.left.every((b) => b.abc === "B2B2 B2B2 B2B2 B2B2")).toBe(true);
    expect(onsetsOf(ex.right)).toHaveLength(16);
  });
  test("property: an exercise has the bars asked for, a note in each hand, and the presets give two different lines", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: TWO_PRESETS.length - 1 }), fc.constantFrom(1, 2, 4, 8), fc.integer(), (p, bars, seed) => {
        const ex = makeExercise(TWO_PRESETS[p]!.right, TWO_PRESETS[p]!.left, bars, seeded(seed));
        const r = onsetsOf(ex.right), l = onsetsOf(ex.left);
        return ex.right.length === bars && ex.left.length === bars && r.length > 0 && l.length > 0 && r.join() !== l.join();
      })
    );
  });
  test("ABC: R over L, four bars a line, the last bar closed", () => {
    const ex = makeExercise(["q"], ["half"], 8, seeded(1));
    const abc = exerciseAbc(ex, 4);
    const lines = abc.split("\n").filter((l) => l.startsWith("[V:"));
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe("[V:R] B4 B4 B4 B4 | B4 B4 B4 B4 | B4 B4 B4 B4 | B4 B4 B4 B4 |");
    expect(lines[3]!.endsWith("|]")).toBe(true);
  });
});

describe("two hands: grading", () => {
  const ex = makeExercise(["ee"], ["half"], 2, seeded(2));
  const right = onsetsOf(ex.right).map((o) => o * 1000);
  const left = onsetsOf(ex.left).map((o) => o * 1000);
  test("every note hit: 100%, every bar clean", () => {
    const g = gradeExercise(ex, 1000, { right: right.map((t) => t + 15), left });
    expect(g.percent).toBe(100);
    expect(g.cleanBars).toBe(2);
  });
  test("a missed note and a stray tap cost the bar they are in", () => {
    const g = gradeExercise(ex, 1000, { right: right.slice(1), left: [...left, 5000] });
    expect(g.right.hit).toBe(right.length - 1);
    expect(g.left.extras).toHaveLength(1);
    expect(g.cleanBars).toBe(0);
    expect(g.percent).toBeLessThan(100);
  });
  test("the window stays under half the hand's shortest gap", () => {
    expect(handWindowMs([0, 0.25, 0.5], 1000)).toBeLessThan(125);
    expect(handWindowMs([0, 2], 1000)).toBe(170);
  });
});
