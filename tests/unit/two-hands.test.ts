import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { RATIOS, gradeBeat, handOnsets, twoHandsAbc, twoHandsWindowMs } from "../../src/lib/games/two-hands";

describe("two hands", () => {
  test("onsets are even in the beat", () => {
    expect(handOnsets(3, 900)).toEqual([0, 300, 600]);
    expect(handOnsets(2, 900)).toEqual([0, 450]);
  });
  test("window is 30% of the hand's own gap, 50 to 120 ms", () => {
    expect(twoHandsWindowMs(3, 1000)).toBe(100);
    expect(twoHandsWindowMs(2, 1000)).toBe(120);
    expect(twoHandsWindowMs(4, 500)).toBe(50);
  });
  const r = { right: 3, left: 2 };
  test("both hands on time is clean; one hand off is not", () => {
    expect(gradeBeat(r, "both", 1000, { right: [5, 340, 660], left: [0, 510] }).ok).toBe(true);
    expect(gradeBeat(r, "both", 1000, { right: [5, 340, 660], left: [0] }).ok).toBe(false);
  });
  test("a hand not asked for must keep still", () => {
    expect(gradeBeat(r, "right", 1000, { right: [0, 333, 667], left: [] }).ok).toBe(true);
    expect(gradeBeat(r, "right", 1000, { right: [0, 333, 667], left: [500] }).ok).toBe(false);
  });
  test("property: every ratio, every tempo, taps exactly on the notes are clean", () => {
    fc.assert(
      fc.property(fc.constantFrom(...RATIOS), fc.integer({ min: 300, max: 1500 }), (ratio, beatMs) =>
        gradeBeat(ratio, "both", beatMs, { right: handOnsets(ratio.right, beatMs), left: handOnsets(ratio.left, beatMs) }).ok
      )
    );
  });
  test("ABC: R over L, the right tuplets", () => {
    const abc = twoHandsAbc({ right: 3, left: 2 });
    expect(abc).toContain("[V:R] (3B2B2B2 (3B2B2B2 |]");
    expect(abc).toContain("[V:L] B2B2 B2B2 |]");
  });
});
