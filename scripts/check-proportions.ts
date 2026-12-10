/**
 * Do the natural proportions and the beat flow (src/lib/line-proportions.ts,
 * rhythm-generation.ts flowWeight) keep what each
 * ladder and course step teaches? For every sung step, each selected figure's
 * count per exercise from the rhythm writer, with and without the
 * proportions the page sends (RUNS draws each). Fails when a step's new figure
 * (not a rest) that came at least once an exercise comes 20% less. Lists,
 * without failing, figures that fall under once in two exercises, and new
 * rests (turned down on purpose: rests are punctuation).
 *   bun run scripts/check-proportions.ts     (RUNS=100; VERBOSE=1 prints every step; FLOW_ONLY=1 the beat flow alone)
 */
import { ladder } from "../src/lib/ladder";
import { TRACKS } from "../src/lib/curriculum/tracks";
import { COURSE_REST_BIAS } from "../src/lib/curriculum/options";
import { selectableRhythmsFor, selectableRhythms } from "../src/lib/selectable-rhythms";
import { meterKindOf, timeSignatureFor } from "../src/lib/meter";
import { unisonProportions, ladderFocus, courseFocus, isRestFigure } from "../src/lib/line-proportions";
import { generateRandomRhythm } from "../src/lib/rhythm-generation";
import type { Rhythm } from "../src/resources/rhythms";

const RUNS = Number(process.env.RUNS ?? 100);

interface Case {
  tag: string;
  meter: string;
  measures: number;
  rhythms: Rhythm[];
  ties: boolean;
  selected: string[];
  focus: string[];
  before?: Record<string, number>;
  after?: Record<string, number>;
}

const cases: Case[] = [];
for (const step of ladder) {
  const u = step.unison;
  if (!u || u.rhythmOnly) continue;
  const focus = ladderFocus(step.id, ladder);
  cases.push({
    tag: `ladder ${step.number} ${step.id}`,
    meter: u.selectedTimeSignature,
    measures: u.measures,
    rhythms: selectableRhythms.filter((r) => u.selectedRhythms.includes(r.name)),
    ties: false,
    selected: u.selectedRhythms,
    focus,
    before: undefined,
    after: unisonProportions({ source: "ladder", selected: u.selectedRhythms, rhythmOnly: false, exactSkips: false, focus }).rhythmBias,
  });
}
for (const track of TRACKS) {
  track.steps.forEach((st, i) => {
    const part = st.notes;
    if (!part) return;
    const meter = part.meters[0];
    const focus = courseFocus(track.steps, i);
    const rhythms = selectableRhythmsFor(meterKindOf(meter)).filter((r) => part.rhythms.includes(r.name));
    cases.push({
      tag: `${track.id} ${st.number}`,
      meter,
      measures: part.measures,
      rhythms,
      ties: part.ties,
      selected: part.rhythms,
      focus,
      // Before: the course's rests turned down, as on 3 December 2026.
      before: Object.fromEntries(rhythms.filter((r) => r.rest === true).map((r) => [r.name, COURSE_REST_BIAS])),
      after: unisonProportions({ source: "course", selected: part.rhythms, rhythmOnly: false, exactSkips: false, restBias: COURSE_REST_BIAS, focus }).rhythmBias,
    });
  });
}

const quiet = { log: console.log, warn: console.warn, error: console.error };
function counts(c: Case, bias: Record<string, number> | undefined, beatFlow = false) {
  const tot: Record<string, number> = {};
  for (let i = 0; i < RUNS; i++) {
    Object.assign(console, { log() {}, warn() {}, error() {} });
    let r: any[] = [];
    try {
      r = generateRandomRhythm(timeSignatureFor(c.meter) as any, c.measures, c.rhythms, [], true, c.ties, bias || beatFlow ? { ...(bias ? { weightBias: bias } : {}), ...(beatFlow ? { beatFlow } : {}) } : undefined);
    } catch {
      // A failed draw counts nothing; check-ladder and check-tracks catch failures.
    } finally {
      Object.assign(console, quiet);
    }
    for (const x of r) if (x.patternIndex == null || x.patternIndex === 0) tot[x.name] = (tot[x.name] ?? 0) + 1;
  }
  return tot;
}

const noted: string[] = [];
const failed: string[] = [];
for (const c of cases) {
  // FLOW_ONLY=1: before is the same proportions without the beat flow, to see the flow alone.
  const b = process.env.FLOW_ONLY ? counts(c, c.after, false) : counts(c, c.before && Object.keys(c.before).length ? c.before : undefined);
  // After: what the page sends, the proportions and the beat flow (unisonProportions).
  const a = counts(c, c.after, true);
  if (process.env.VERBOSE) {
    console.log(`${c.tag.padEnd(30)} ${c.selected.map((n) => `${n}${c.focus.includes(n) ? "*" : ""} ${((b[n] ?? 0) / RUNS).toFixed(1)}->${((a[n] ?? 0) / RUNS).toFixed(1)}`).join("  ")}`);
  }
  for (const n of c.selected) {
    const bb = (b[n] ?? 0) / RUNS;
    const aa = (a[n] ?? 0) / RUNS;
    const isNew = c.focus.includes(n);
    if (isNew && !isRestFigure(n) && bb >= 1 && aa < bb * 0.8) failed.push(`${c.tag}: new figure ${n} ${bb.toFixed(1)} -> ${aa.toFixed(1)} an exercise`);
    else if ((bb >= 0.5 && aa < 0.5) || (isNew && aa < bb * 0.8)) noted.push(`${c.tag}: ${n} ${bb.toFixed(1)} -> ${aa.toFixed(1)}`);
  }
}
console.log(`${cases.length} sung steps, ${RUNS} draws each`);
console.log("noted (rests turned down on purpose, or rare figures):\n  " + (noted.join("\n  ") || "none"));
if (failed.length) {
  console.log("FAIL, a step's new figure crowded out:\n  " + failed.join("\n  "));
  process.exit(1);
}
console.log("PASS: every step's new figure comes as often as before");
