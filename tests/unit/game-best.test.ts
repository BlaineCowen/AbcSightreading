import { beforeEach, describe, expect, test } from "bun:test";

// A localStorage for bun (the games keep bests in the browser's).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
const { readBest, recordBest } = await import("../../src/lib/games/game-best");

describe("game bests", () => {
  beforeEach(() => store.clear());
  test("nothing until a score", () => {
    expect(readBest("echo")).toBeNull();
    expect(recordBest("echo", 0, "0 bars")).toBe(false);
    expect(readBest("echo")).toBeNull();
  });
  test("only a higher score replaces the best", () => {
    expect(recordBest("echo", 5, "5 bars")).toBe(true);
    expect(recordBest("echo", 3, "3 bars")).toBe(false);
    expect(recordBest("echo", 5, "5 bars")).toBe(false);
    expect(readBest("echo")?.label).toBe("5 bars");
    expect(recordBest("echo", 9, "9 bars")).toBe(true);
    expect(readBest("echo")?.score).toBe(9);
  });
  test("games are kept apart, and bad storage reads as none", () => {
    recordBest("echo", 4, "4 bars");
    recordBest("note-rain", 30, "30 notes named");
    expect(readBest("echo")?.score).toBe(4);
    expect(readBest("note-rain")?.score).toBe(30);
    store.set("sr-game-best", "not json");
    expect(readBest("echo")).toBeNull();
  });
});
