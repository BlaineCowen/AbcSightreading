/**
 * Rhythm Echo (12 December 2026; Blaine liked another site's call-and-response
 * game: "let's do all that"): the game plays a bar of rhythm on a woodblock
 * over the click, and the player taps it back in the very next bar, the click
 * going on. One bar heard, one bar echoed, again and again, the music hidden
 * until the bar is echoed. One miss ends the run; the score is the bars
 * echoed in a row, and every ECHO_SPEEDUP_EVERY bars it goes a little faster.
 *
 * Echo clapping is the oldest rhythm drill in a Kodály room: hear it, give it
 * back, then see how it is written. The bars come from abcStepByStep's rhythm
 * steps (rhythm-levels.ts), a long exercise asked for once and played a bar
 * at a time, so a run is not a request a bar.
 *
 * Pure: the ABC split into bars, each bar's attacks, and grading one echo.
 */

/** The project's ABC unit: L:1/32, a quarter is 8. */
export const UNITS_PER_QUARTER = 8;

/** One bar of a rhythm-only exercise: its ABC, the attacks (units from the bar's start) and its length. */
export type EchoBar = { abc: string; onsets: number[]; units: number };

/**
 * The header and the bars of a rhythm-only exercise from /api/generate
 * (`B8 B4B4 z8 |...`, perc clef). Lyric lines and comments are left out:
 * a bar is drawn on its own, after it is echoed.
 */
export function splitBars(abc: string): { header: string[]; bars: EchoBar[] } {
  const lines = abc.split("\n").map((l) => l.trimEnd());
  const header: string[] = [];
  const body: string[] = [];
  for (const l of lines) {
    if (/^[A-Za-z]:/.test(l) && !/^w:/.test(l)) header.push(l.trim());
    else if (/^%%/.test(l)) header.push(l.trim());
    else if (/^%/.test(l) || /^w:/.test(l) || !l.trim()) continue;
    else body.push(l);
  }
  const bars = body
    .join(" ")
    .split("|")
    .map((b) => b.trim())
    .filter((b) => /[A-Ga-gz]/.test(b))
    .map(barOf);
  return { header, bars };
}

/**
 * A bar's attacks: each note's start, a tie's second half not attacked again.
 * Notes are `B8`, `B4`, rests `z8`; a `-` after a note ties it on; `(3` and
 * other tuplet marks are not used by the rhythm steps the game draws from.
 */
export function barOf(abc: string): EchoBar {
  const onsets: number[] = [];
  let at = 0;
  let tied = false;
  for (const m of abc.matchAll(/([A-Ga-gz])[,']*(\d+)?(\/\d*)?(-?)/g)) {
    const rest = m[1] === "z";
    const len = lengthOf(m[2], m[3]);
    if (!rest && !tied) onsets.push(at);
    tied = !rest && m[4] === "-";
    at += len;
  }
  return { abc, onsets, units: at };
}
function lengthOf(num?: string, slash?: string) {
  const n = num ? Number(num) : 1;
  if (!slash) return n;
  const d = slash.length > 1 ? Number(slash.slice(1)) : 2;
  return n / d;
}

/** The ABC to draw one bar on its own: the exercise's header, the bar, a final barline. */
export const barAbc = (header: string[], bar: EchoBar) => `${header.join("\n")}\n${bar.abc} |]`;

// ── Grading an echo ─────────────────────────────────────────────────────────

/**
 * How far off a tap may be and still be the note: a quarter of a beat, but
 * never under ECHO_WINDOW_MIN_MS (a fast bar is not graded tighter than a
 * hand can be) or over ECHO_WINDOW_MAX_MS (a slow one is not a free-for-all).
 */
export const ECHO_WINDOW_MIN_MS = 90;
export const ECHO_WINDOW_MAX_MS = 170;
export const echoWindowMs = (beatMs: number) => Math.max(ECHO_WINDOW_MIN_MS, Math.min(ECHO_WINDOW_MAX_MS, beatMs * 0.25));

export type EchoMark = { onsetMs: number; tapMs: number | null; offMs: number | null };
export type EchoResult = {
  /** Every note tapped within the window, and no tap that was not a note. */
  ok: boolean;
  marks: EchoMark[];
  /** Taps that matched no note (a wrong extra). */
  extras: number[];
};

/**
 * One echo graded: `onsetsMs` when each note should come and `tapsMs` when
 * the player tapped, both from the echo bar's first beat with the device's
 * lag already taken off. Each note takes the nearest tap inside the window,
 * each tap once; a tap left over is an extra and ends the run, as a note
 * with no tap does.
 */
export function gradeEcho(onsetsMs: number[], tapsMs: number[], windowMs: number): EchoResult {
  const taps = [...tapsMs].sort((a, b) => a - b);
  const used = new Set<number>();
  const marks: EchoMark[] = onsetsMs.map((o) => {
    let best = -1;
    for (let i = 0; i < taps.length; i++) {
      if (used.has(i)) continue;
      const d = Math.abs(taps[i]! - o);
      if (d <= windowMs && (best < 0 || d < Math.abs(taps[best]! - o))) best = i;
    }
    if (best < 0) return { onsetMs: o, tapMs: null, offMs: null };
    used.add(best);
    return { onsetMs: o, tapMs: taps[best]!, offMs: taps[best]! - o };
  });
  const extras = taps.filter((_, i) => !used.has(i));
  return { ok: marks.every((m) => m.tapMs !== null) && extras.length === 0, marks, extras };
}

// ── The run ───────────────────────────────────────────────────────────────

/** Every this many bars echoed, the tempo goes up ECHO_SPEEDUP_BPM. */
export const ECHO_SPEEDUP_EVERY = 4;
export const ECHO_SPEEDUP_BPM = 4;
/** No faster than this, however long the run. */
export const ECHO_TOP_BPM = 160;
export const ECHO_TEMPOS = [60, 72, 84, 96, 108];
/** The tempo after `echoed` bars, from `start`. */
export const echoBpm = (start: number, echoed: number) => Math.min(ECHO_TOP_BPM, start + Math.floor(echoed / ECHO_SPEEDUP_EVERY) * ECHO_SPEEDUP_BPM);
/** Bars asked of the generator at a time; more are asked for before they run out. */
export const ECHO_BATCH_BARS = 8;
