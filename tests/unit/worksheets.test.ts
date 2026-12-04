import { describe, expect, test } from "bun:test";
import { FAMILIES, levelsFor, practiceHref, validSpec, worksheetTitle, writeExercise, type WorksheetFamily } from "../../src/lib/worksheets";
import { packExercise, unpackExercise } from "../../src/lib/exercise-link";
import { assembleUnisonAbc } from "../../src/lib/generateUnison";
import { renderChoral } from "../../src/lib/generateChoral";
import { checkAnswerKey, syllableFor, withoutLyrics } from "../../scripts/worksheet-answer-check";

describe("levelsFor", () => {
  test("one level: every exercise at it", () => {
    expect(levelsFor({ level: 4, count: 5, mode: "top" })).toEqual([4, 4, 4, 4, 4]);
  });
  test("a band climb runs from the course's first note step to the one chosen", () => {
    const l = levelsFor({ family: "band", level: 17, count: 10, mode: "progressive" });
    expect(l[0]).toBe(3);
    expect(l[9]).toBe(17);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
  });
  test("a climb starts at 1, ends at the level chosen, and never steps down", () => {
    for (const level of [2, 3, 4, 5]) for (const count of [5, 10] as const) {
      const l = levelsFor({ level, count, mode: "progressive" });
      expect(l.length).toBe(count);
      expect(l[0]).toBe(1);
      expect(l[l.length - 1]).toBe(level);
      for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThanOrEqual(l[i - 1]);
      expect(new Set(l).size).toBe(Math.min(level, count));
    }
  });
});

describe("specs and titles", () => {
  test("validSpec refuses what a family does not have", () => {
    expect(validSpec({ family: "nyssma", level: 5, voice: "bass", count: 10, mode: "top" })).toBe(true);
    expect(validSpec({ family: "nyssma", level: 6, voice: "bass", count: 10, mode: "top" })).toBe(false);
    expect(validSpec({ family: "tmea", level: 4, voice: "treble", count: 5, mode: "top" })).toBe(false);
    expect(validSpec({ family: "uil", level: 3, voice: "4 Part Mixed", count: 7 as 5, mode: "top" })).toBe(false);
    expect(validSpec({ family: "uil", level: 3, voice: "4 Part Mixed", count: 40, mode: "top" })).toBe(true);
    expect(validSpec({ family: "orchestra", level: 17, voice: "orch-cello", count: 20, mode: "progressive" })).toBe(true);
  });
  test("band titles count steps", () => {
    expect(worksheetTitle({ family: "band", level: 17, voice: "band-horn", count: 10, mode: "progressive" })).toBe("Band Steps 3 to 17 · French horn");
  });
  test("titles name the climb", () => {
    expect(worksheetTitle({ family: "uil", level: 5, voice: "4 Part Mixed", count: 10, mode: "progressive" })).toBe("Texas UIL Choir Levels 1 to 5 · SATB");
    expect(worksheetTitle({ family: "nyssma", level: 3, voice: "bass", count: 5, mode: "top" })).toBe("NYSSMA Voice Level III · Bass clef");
  });
});

describe("syllableFor", () => {
  test("movable do, chromatics and la-based minor", () => {
    expect(syllableFor("F", 6, -1)).toBe("fa"); // B flat in F
    expect(syllableFor("F", 6, 0)).toBe("fi"); // B natural in F
    expect(syllableFor("D", 4, 1)).toBe("fi"); // G sharp in D
    expect(syllableFor("D", 5, 1)).toBe("si"); // A sharp in D
    expect(syllableFor("Am", 5, 0)).toBe("la"); // A in A minor
    expect(syllableFor("Am", 4, 1)).toBe("si"); // G sharp in A minor
    expect(syllableFor("Bb", 2, -1)).toBe("fa"); // E flat in B flat
  });
});

/** Every family, level and voice: one exercise each, its key right and its link carrying the same notes. */
const cells: [WorksheetFamily, number, string][] = [];
for (const [family, f] of Object.entries(FAMILIES) as [WorksheetFamily, (typeof FAMILIES)[WorksheetFamily]][])
  for (const l of f.levels) for (const v of f.voices) cells.push([family, l.n, v.id]);

describe("every level and voice", () => {
  test.each(cells)("%s level %d, %s", async (family, level, voice) => {
    const ex = writeExercise(family, level, voice);
    for (const under of FAMILIES[family].under) {
      if (under === "none") expect(ex.abc.none).not.toContain("\nw:");
      else {
        expect(checkAnswerKey(ex.abc[under], under)).toEqual([]);
        expect(withoutLyrics(ex.abc[under])).toBe(ex.abc.none);
      }
    }
    const opened = await unpackExercise(await packExercise(ex.linked));
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const again = opened.exercise.kind === "unison"
      ? assembleUnisonAbc(opened.exercise.score, { showSolfege: false, showRhythmSyllables: false })
      : renderChoral(opened.exercise.result.exercise!, { lyrics: null, chordSymbols: false });
    const notes = (abc: string) => abc.split("\n").filter((l) => !/^[A-Za-z]:|^%/.test(l)).join("\n");
    expect(notes(again)).toBe(notes(ex.abc.none));
  });
});

describe("a sheet's QR link", () => {
  test("opens the practice page on the sheet's level and voice", () => {
    expect(practiceHref("nyssma", 5, "bass")).toBe("/sightreading?nyssma=nyssma-voice-5&clef=bass&range=4-15");
    expect(practiceHref("tmea", 4, "Tenor")).toBe("/sightreading?tmea=tmea-voice-4-tenor");
    expect(practiceHref("uil", 3, "4 Part Mixed")).toBe("/choral-sightreading?uil=UIL+3&voicing=4+Part+Mixed");
    expect(practiceHref("band", 12, "band-alto-sax")).toBe("/sightreading?track=band-alto-sax-12&part=notes");
    expect(practiceHref("orchestra", 9, "orch-viola")).toBe("/sightreading?track=orch-viola-09&part=notes");
  });
});
