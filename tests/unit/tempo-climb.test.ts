import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { CLIMB_TOP_BPM, LINE_NOTES, answerable, climbBpm, lineAbc, makeLine, missedAt } from "../../src/lib/games/tempo-climb";
import { RAIN_LEVELS } from "../../src/lib/games/note-rain";

describe("tempo", () => {
  test("climbs 2 a note, stops at the top", () => {
    expect(climbBpm(60, 0)).toBe(60);
    expect(climbBpm(60, 5)).toBe(70);
    expect(climbBpm(60, 10_000)).toBe(CLIMB_TOP_BPM);
  });
});

describe("lines", () => {
  test("property: eight notes from the pool, never the same twice running", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: RAIN_LEVELS.length - 1 }), fc.integer(), (lv, seed) => {
        let x = seed >>> 0 || 1;
        const rand = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
        const pool = RAIN_LEVELS[lv]!.steps.treble;
        const line = makeLine(pool, {}, null, rand);
        return line.length === LINE_NOTES && line.every((s) => pool.includes(s)) && line.every((s, i) => i === 0 || s !== line[i - 1]);
      })
    );
  });
  test("ABC: quarters, two bars, the key and clef", () => {
    const abc = lineAbc([30, 32, 34, 36, 38, 28, 29, 31], "treble", "G");
    expect(abc).toContain("K:G clef=treble");
    expect(abc.split("\n").pop()).toBe("E2 G2 B2 d2 | f2 C2 D2 F2 |]");
  });
});

describe("answering in time", () => {
  // Beats a second apart; note 2's beat starts at 2 s and is booked, note 3's at 3 s.
  const beatAt = [0, 1, 2, 3];
  test("the cursor's note, or one ahead, may be named", () => {
    expect(answerable(beatAt, 2, 1.0, 1)).toBe(2);
    expect(answerable(beatAt, 2, 0.9, 1)).toBeNull();
    expect(answerable(beatAt, 4, 3.5, 1)).toBeNull();
  });
  test("a beat over without its name is a miss", () => {
    expect(missedAt(beatAt, 1, 1.9)).toBeNull();
    expect(missedAt(beatAt, 1, 2.1)).toBe(1);
    expect(missedAt(beatAt, 3, 9)).toBeNull();
  });
});

describe("the staff's place", () => {
  test("in beats: negative in the count-in, through each beat at its own length", async () => {
    const { beatPosAt } = await import("../../src/lib/games/tempo-climb");
    const beatAt = [2, 3, 3.5];
    expect(beatPosAt(beatAt, 0, 1)).toBe(-2);
    expect(beatPosAt(beatAt, 2.5, 1)).toBe(0.5);
    expect(beatPosAt(beatAt, 3.25, 1)).toBe(1.5);
    expect(beatPosAt(beatAt, 9, 1)).toBe(2);
    expect(beatPosAt([], 9, 1)).toBe(0);
  });
  test("property: never goes back as time goes on", async () => {
    const { beatPosAt } = await import("../../src/lib/games/tempo-climb");
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0.1, max: 2, noNaN: true }), { minLength: 1, maxLength: 20 }), fc.array(fc.double({ min: 0, max: 40, noNaN: true }), { minLength: 2, maxLength: 30 }), (gaps, times) => {
        const beatAt: number[] = [1];
        for (const g of gaps) beatAt.push(beatAt[beatAt.length - 1]! + g);
        const ts = [...times].sort((a, b) => a - b);
        const ps = ts.map((t) => beatPosAt(beatAt, t, 0.5));
        return ps.every((p, i) => i === 0 || p >= ps[i - 1]! - 1e-9);
      })
    );
  });
});
