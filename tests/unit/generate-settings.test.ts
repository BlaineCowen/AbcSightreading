import { describe, expect, test } from "bun:test";
import { POST } from "../../src/pages/api/generate/index";
import { timeSignatureFor } from "../../src/lib/meter";
import { selectableRhythms } from "../../src/lib/selectable-rhythms";
import { NO_NOTES_MESSAGE } from "../../src/lib/skip-settings";

/**
 * /api/generate with notes and a range that cannot make a line: the reader's
 * settings, so a 400 with the reason, never a 500 (scripts/health-alerts.ts
 * counts those). Production, 21 December 2026: two 500s from one visitor.
 */
async function generate(over: Record<string, unknown>) {
  const params = {
    bpm: 60, tempo: 60, clef: "treble", selectedClef: "treble",
    timeSig: timeSignatureFor("4/4"), selectedTimeSignature: "4/4",
    measures: 8, maxSkip: 4, key: "F", range: { min: 14, max: 21 },
    rhythms: selectableRhythms.filter((r) => ["quarter", "half", "eighthEighth"].includes(r.name)),
    scaleDegrees: [1, 3, 5], selectedSharpDegrees: [], selectedFlatDegrees: [],
    progressions: true, accidentalsFollowStep: true,
    partsObject: { numofParts: 1, parts: { Unison: { order: 0, smallName: "U" } } },
    ...over,
  };
  const request = new Request("http://localhost/api/generate", { method: "POST", body: JSON.stringify(params) });
  const res = (await POST({ request } as any)) as Response;
  return { status: res.status, body: await res.json() };
}

describe("settings that cannot make a line are a 400", () => {
  test("the page's defaults write an exercise", async () => {
    expect((await generate({})).status).toBe(200);
  });
  test("no notes selected says so, whatever the range", async () => {
    for (const range of [{ min: 14, max: 21 }, { min: 7, max: 28 }]) {
      const r = await generate({ scaleDegrees: [], range });
      expect(r.status).toBe(400);
      expect(r.body.error).toBe(NO_NOTES_MESSAGE);
    }
  });
  test("a two-note range that holds none of the notes", async () => {
    const r = await generate({ range: { min: 15, max: 16 } });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("No valid notes found in range");
  });
  test("no do, mi or so selected", async () => {
    const r = await generate({ scaleDegrees: [4, 6] });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("No tonic notes found");
  });
  test("an altered note alone still brings its resolution, so it is not 'no notes'", async () => {
    expect((await generate({ scaleDegrees: [], selectedSharpDegrees: [4] })).body.error).not.toBe(NO_NOTES_MESSAGE);
  });
});
