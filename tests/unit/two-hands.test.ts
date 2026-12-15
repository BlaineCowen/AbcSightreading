import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { BAR_BEATS, CELLS, TWO_LEVELS, gradeBar, handWindowMs, makeLine, makePair, pairAbc } from "../../src/lib/games/two-hands";

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
};

describe("two hands: the lines", () => {
  test("property: every line fills the bar exactly, from its level's cells", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: TWO_LEVELS.length - 1 }), fc.integer(), (lv, seed) => {
        const pool = TWO_LEVELS[lv]!.right;
        const l = makeLine(pool, seeded(seed));
        const beats = l.cells.reduce((a, c) => a + CELLS[c].beats, 0);
        return beats === BAR_BEATS && l.cells.every((c) => pool.includes(c)) && l.onsets.every((o, i) => o >= 0 && o < BAR_BEATS && (i === 0 || o > l.onsets[i - 1]!));
      })
    );
  });
  test("property: the two hands never read the same line, and each has two notes", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: TWO_LEVELS.length - 1 }), fc.integer(), (lv, seed) => {
        const p = makePair(lv, seeded(seed));
        return p.right.onsets.join() !== p.left.onsets.join() && p.right.onsets.length >= 2 && p.left.onsets.length >= 2;
      })
    );
  });
  test("ABC: two one-line staves, R over L", () => {
    const abc = pairAbc({ right: makeLine(["ee"]), left: makeLine(["half"]) });
    expect(abc).toContain("%%staves [R L]");
    expect(abc).toContain("[V:R] B2B2 B2B2 B2B2 B2B2 |]");
    expect(abc).toContain("[V:L] B8 B8 |]");
  });
});

describe("two hands: grading a bar", () => {
  const p = { right: makeLine(["ee"]), left: makeLine(["half"]) };
  test("both hands on their notes is clean", () => {
    const r = gradeBar(p, 1000, { right: [0, 510, 1000, 1490, 2005, 2500, 3000, 3480], left: [10, 1995] });
    expect(r.ok).toBe(true);
  });
  test("a missed note or a stray tap in either hand is not", () => {
    expect(gradeBar(p, 1000, { right: [0, 510, 1000, 1490, 2005, 2500, 3000, 3480], left: [10] }).ok).toBe(false);
    expect(gradeBar(p, 1000, { right: [0, 510, 1000, 1490, 2005, 2500, 3000, 3480], left: [10, 1000, 1995] }).ok).toBe(false);
  });
  test("the window stays under half the hand's shortest gap", () => {
    expect(handWindowMs([0, 0.25, 0.5], 1000)).toBeLessThan(125);
    expect(handWindowMs([0, 2], 1000)).toBe(170);
  });
});
