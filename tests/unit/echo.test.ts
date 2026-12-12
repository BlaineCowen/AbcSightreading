import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { barOf, echoBpm, echoWindowMs, gradeEcho, splitBars, ECHO_TOP_BPM } from "../../src/lib/games/echo";

const ABC = `X:1 
M:4/4
L:1/32
%%percmap B claves normal
V:U stem=up
K:C clef=perc stafflines=1 
%            End of header, start of tune body: 
B8 B8 B4B4 B8 |B16 z8 B8 |B24 B8 |B32 |`;

describe("splitBars", () => {
  test("header kept, comment dropped, four bars", () => {
    const { header, bars } = splitBars(ABC);
    expect(header.some((h) => h.startsWith("K:"))).toBe(true);
    expect(header.some((h) => h.includes("End of header"))).toBe(false);
    expect(bars.map((b) => b.abc)).toEqual(["B8 B8 B4B4 B8", "B16 z8 B8", "B24 B8", "B32"]);
    for (const b of bars) expect(b.units).toBe(32);
  });
  test("attacks: rests and the second half of a tie are not attacked", () => {
    expect(barOf("B8 B8 B4B4 B8").onsets).toEqual([0, 8, 16, 20, 24]);
    expect(barOf("B16 z8 B8").onsets).toEqual([0, 24]);
    expect(barOf("B8- B8 B16").onsets).toEqual([0, 16]);
  });
});

describe("gradeEcho", () => {
  const on = [0, 500, 1000, 1250, 1500];
  test("all on time is clean", () => {
    expect(gradeEcho(on, on.map((t) => t + 30), 120).ok).toBe(true);
  });
  test("a missing note fails", () => {
    const r = gradeEcho(on, [0, 500, 1000, 1500], 120);
    expect(r.ok).toBe(false);
    expect(r.marks[3]!.tapMs).toBeNull();
  });
  test("an extra tap fails", () => {
    const r = gradeEcho(on, [...on, 1750], 120);
    expect(r.ok).toBe(false);
    expect(r.extras).toEqual([1750]);
  });
  test("too late is a miss and an extra", () => {
    const r = gradeEcho([0, 500], [0, 700], 120);
    expect(r.ok).toBe(false);
  });
  test("property: shifting every tap inside the window stays clean", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 40 }), { minLength: 1, maxLength: 12 }), fc.integer({ min: -59, max: 59 }), (gaps, shift) => {
        let t = 0;
        // Notes at least 250 ms apart, the window 120: a tap can't belong to two notes.
        const onsets = gaps.map((g) => (t += 250 + g * 10));
        return gradeEcho(onsets, onsets.map((o) => o + shift), 120).ok;
      })
    );
  });
  test("property: dropping any one tap fails", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.nat(), (n, k) => {
        const onsets = Array.from({ length: n }, (_, i) => i * 300);
        const taps = onsets.filter((_, i) => i !== k % n);
        return !gradeEcho(onsets, taps, 120).ok;
      })
    );
  });
});

describe("tempo", () => {
  test("window stays between its limits", () => {
    expect(echoWindowMs(200)).toBe(90);
    expect(echoWindowMs(1000)).toBe(170);
    expect(echoWindowMs(500)).toBe(125);
  });
  test("speeds up every 4 bars, never past the top", () => {
    expect(echoBpm(72, 0)).toBe(72);
    expect(echoBpm(72, 3)).toBe(72);
    expect(echoBpm(72, 4)).toBe(76);
    expect(echoBpm(72, 1000)).toBe(ECHO_TOP_BPM);
  });
});
