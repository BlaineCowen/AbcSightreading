import { describe, expect, test } from "bun:test";
import { COUNT_BEATS, countWord, countWords } from "../../src/lib/games/count-in";

describe("count-in", () => {
  test("1, 2, Ready, Go on the four beats, nothing either side", () => {
    expect(countWord(0.9, 1, 0.5)).toBeNull();
    expect(countWord(1, 1, 0.5)).toBe("1");
    expect(countWord(1.6, 1, 0.5)).toBe("2");
    expect(countWord(2.2, 1, 0.5)).toBe("Ready");
    expect(countWord(2.99, 1, 0.5)).toBe("Go");
    expect(countWord(3, 1, 0.5)).toBeNull();
    expect(COUNT_BEATS).toBe(4);
  });
  test("other bar lengths: numbers, then Ready, Go", () => {
    expect(countWords(3)).toEqual(["1", "Ready", "Go"]);
    expect(countWords(6)).toEqual(["1", "2", "3", "4", "Ready", "Go"]);
    expect(countWord(0.5, 0, 1, 2)).toBe("Ready");
  });
});
