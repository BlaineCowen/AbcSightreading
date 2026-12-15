#!/usr/bin/env node
/**
 * Engrave the music fragments for the /games card scenes with LilyPond.
 *
 *   node scripts/render-game-scenes.mjs
 *
 * Writes clean, cropped, path-only SVGs into src/assets/svgs/scenes/ with every
 * colour normalised to `currentColor` and `lp-*` classes on staff, clef, meter,
 * barlines, rests, beams and individual notes so the Astro scenes can style and
 * animate them with pure CSS.
 *
 * Single notes (note-*.svg) are engraved on a real 5-line treble staff so their
 * stems, proportions and ledger lines are LilyPond's own, then stripped of the
 * staff lines and normalised to a shared coordinate system:
 *   x = 0 at the horizontal centre of the notehead
 *   y = 0 at the middle staff line (B4)
 * That lets Tempo Climb and Note Rain drop any note directly onto a LilyPond
 * treble staff at the exact same scale with sub-pixel pitch alignment.
 *
 * Requires LilyPond 2.26 (brew install lilypond); override with
 * LILYPOND=/path/to/lilypond. Vercel has no LilyPond, so the output is
 * committed; re-run this whenever any scene's music changes.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "src/assets/svgs/scenes");
const DEFAULT_LILYPOND = fs.existsSync("/opt/homebrew/bin/lilypond")
  ? "/opt/homebrew/bin/lilypond"
  : "lilypond";
const LILYPOND = process.env.LILYPOND ?? DEFAULT_LILYPOND;
const EXPECTED_VERSION = "2.26";

/** Helper to tag a single note (both its NoteHead and its Stem) with a class. */
const tagNote = (cls, pitchDur, beamCls = null) => {
  const beam = beamCls
    ? `\\tweak output-attributes #'((class . "${beamCls}")) [`
    : "";
  return `\\tweak output-attributes #'((class . "${cls}")) \\tweak Stem.output-attributes #'((class . "${cls}")) ${pitchDur}${beam}`;
};

/** Full engraved music fragments for the scenes. */
const SCENES = {
  /**
   * Tap the rhythm: two 4/4 bars on a one-line percussion staff with real
   * percussion clef, numeric 4/4 time signature, beamed eighths, quarter rest
   * and final half note.
   */
  "rhythm-bars": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 54\mm
  ragged-right = ##f
}
\new RhythmicStaff \with {
  \consists "Clef_engraver"
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override Clef.output-attributes = #'((class . "lp-clef"))
  \override TimeSignature.output-attributes = #'((class . "lp-meter"))
  \override BarLine.output-attributes = #'((class . "lp-bar"))
  \override Rest.output-attributes = #'((class . "lp-rest"))
} {
  \clef percussion
  \numericTimeSignature
  \time 4/4
  \stemUp
  ${tagNote("lp-n1", "c4")}
  ${tagNote("lp-n2", "c8", "lp-b1")}
  ${tagNote("lp-n3", "c8]")}
  ${tagNote("lp-n4", "c4")}
  r4 |
  ${tagNote("lp-n5", "c8", "lp-b2")}
  ${tagNote("lp-n6", "c8]")}
  ${tagNote("lp-n7", "c4")}
  ${tagNote("lp-n8", "c2")}
  \bar "|."
}
`,

  /**
   * Rhythm Echo: one compact 4/4 bar (quarter, two beamed eighths, half note)
   * on a one-line rhythmic staff, reused in both the Listen and Echo panels.
   */
  "echo-bar": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 24\mm
  ragged-right = ##f
}
\new RhythmicStaff \with {
  \omit TimeSignature
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override BarLine.output-attributes = #'((class . "lp-bar"))
} {
  \time 4/4
  \stemUp
  \bar "|"
  ${tagNote("lp-n1", "c4")}
  ${tagNote("lp-n2", "c8", "lp-b1")}
  ${tagNote("lp-n3", "c8]")}
  ${tagNote("lp-n4", "c2")}
  \bar "|."
}
`,

  /**
   * Two Hands: two completely separate one-line rhythm staves (no span barline
   * or system start bar connecting them), rhythmically aligned by beat:
   *   Top (Right hand): quarter, two eighths, quarter rest, quarter
   *   Bottom (Left hand): half note, two eighths, quarter
   */
  "two-hands": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 43\mm
  ragged-right = ##f
}
\layout {
  \context {
    \Score
    \omit SystemStartBar
  }
}
<<
  \new RhythmicStaff \with {
    \omit TimeSignature
    \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
    \override BarLine.output-attributes = #'((class . "lp-bar"))
    \override Rest.output-attributes = #'((class . "lp-rest"))
    \override VerticalAxisGroup.staff-staff-spacing = #'((basic-distance . 5.4) (minimum-distance . 5.4) (padding . 1))
  } {
    \time 4/4
    \stemUp
    \bar "|"
    ${tagNote("lp-r1", "c4")}
    ${tagNote("lp-r2", "c8", "lp-rb1")}
    ${tagNote("lp-r3", "c8]")}
    r4
    ${tagNote("lp-r4", "c4")}
    \bar "|."
  }
  \new RhythmicStaff \with {
    \omit TimeSignature
    \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
    \override BarLine.output-attributes = #'((class . "lp-bar"))
  } {
    \time 4/4
    \stemUp
    \bar "|"
    ${tagNote("lp-l1", "c2")}
    ${tagNote("lp-l2", "c8", "lp-lb1")}
    ${tagNote("lp-l3", "c8]")}
    ${tagNote("lp-l4", "c4")}
    \bar "|."
  }
>>
`,

  /**
   * Interval ear training: a real 5-line treble staff with E4 and B4 (a 5th),
   * spaced generously so the dashed distance arc fits cleanly between them.
   */
  "intervals": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 33\mm
  ragged-right = ##f
}
\new Staff \with {
  \omit TimeSignature
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override Clef.output-attributes = #'((class . "lp-clef"))
  \override BarLine.output-attributes = #'((class . "lp-bar"))
} {
  \clef treble
  \bar "|"
  ${tagNote("lp-n1", "e'4")}
  ${tagNote("lp-n2", "b'4")}
  \bar "|"
}
`,

  /**
   * Tempo Climb: a wide 5-line treble staff with a real LilyPond treble clef
   * and no notes (notes scroll across it from note-*.svg at the exact same scale).
   */
  "tempo-staff": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 58\mm
  ragged-right = ##f
}
\new Staff \with {
  \omit TimeSignature
  \omit BarLine
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override Clef.output-attributes = #'((class . "lp-clef"))
} {
  \clef treble
  s1 s1 s1 s1
}
`,

  /**
   * Note Rain: a wider 5-line treble staff (scaled slightly smaller at the
   * bottom of the card) with a real LilyPond treble clef.
   */
  "noterain-staff": String.raw`\version "2.26.0"
\paper {
  indent = 0
  line-width = 83\mm
  ragged-right = ##f
}
\new Staff \with {
  \omit TimeSignature
  \omit BarLine
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override Clef.output-attributes = #'((class . "lp-clef"))
} {
  \clef treble
  s1 s1 s1 s1
}
`,
};

/**
 * Single quarter notes engraved on a 5-line treble staff, then normalised to
 * (x = 0 at notehead centre, y = 0 at middle staff line B4).
 */
const SINGLE_NOTES = {
  "note-c4": "c'4",
  "note-d4": "d'4",
  "note-e4": "e'4",
  "note-f4": "f'4",
  "note-g4": "g'4",
  "note-a4": "a'4",
  "note-b4": "b'4",
  "note-c5": "c''4",
  "note-d5": "d''4",
  "note-e5": "e''4",
  "note-f5": "f''4",
};

const lyForSingleNote = (pitchDur) => String.raw`\version "2.26.0"
\paper {
  indent = 0
}
\new Staff \with {
  \omit TimeSignature
  \omit BarLine
  \omit Clef
  \override StaffSymbol.output-attributes = #'((class . "lp-staff"))
  \override LedgerLineSpanner.output-attributes = #'((class . "lp-ledger"))
  \override NoteHead.output-attributes = #'((class . "lp-head"))
  \override Stem.output-attributes = #'((class . "lp-stem"))
} {
  \clef treble
  ${pitchDur}
}
`;

function checkLilypond() {
  let out;
  try {
    out = execFileSync(LILYPOND, ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    throw new Error(
      `Could not run "${LILYPOND}" (${err.message}). Install LilyPond (brew install lilypond) or set LILYPOND=/path/to/lilypond.`
    );
  }
  const version = /LilyPond (\d+\.\d+(?:\.\d+)?)/.exec(out)?.[1] ?? "unknown";
  if (!version.startsWith(EXPECTED_VERSION)) {
    console.warn(
      `warning: LilyPond ${version} found; scenes were engraved against ${EXPECTED_VERSION}.x`
    );
  }
  return version;
}

/**
 * Clean a cropped LilyPond SVG into { viewBox, body } with every glyph as a
 * path and every colour normalised to currentColor. Preserves class="lp-*"
 * attributes emitted via LilyPond output-attributes.
 */
function toFragment(svg, id) {
  const root = /<svg\b([^>]*)>/.exec(svg);
  if (!root) throw new Error(`${id}: no <svg> root`);
  const viewBoxRaw = /viewBox="([^"]+)"/.exec(root[1])?.[1];
  if (!viewBoxRaw) throw new Error(`${id}: no viewBox`);
  const nums = viewBoxRaw.trim().split(/\s+/).map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) {
    throw new Error(`${id}: bad viewBox "${viewBoxRaw}"`);
  }

  let body = svg.slice(root.index + root[0].length, svg.lastIndexOf("</svg>"));
  body = body
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .replace(/<a\b[^>]*>|<\/a>/g, "")
    .replace(/\s+xlink:[\w-]+="[^"]*"/g, "")
    .replace(/\b(fill|stroke)="(?!none")[^"]*"/g, '$1="currentColor"')
    .replace(/\s+fill="currentColor"/g, "")
    .replace(/>\s+</g, "><")
    .trim();

  const banned = [/<text\b/, /<image\b/, /url\(/, /xlink/, /rgb\(/];
  for (const re of banned) {
    if (re.test(body)) throw new Error(`${id}: unexpected content matching ${re}`);
  }
  if (!body) throw new Error(`${id}: empty body`);
  return { viewBox: nums, body };
}

/**
 * Remove balanced `<g class="lp-staff">...</g>` from a cleaned fragment, and
 * return its staff-line Y coordinates in ascending order.
 */
function extractAndStripStaff(body, id) {
  const startToken = '<g class="lp-staff">';
  const start = body.indexOf(startToken);
  if (start === -1) throw new Error(`${id}: missing lp-staff group`);
  let depth = 0;
  let idx = start;
  let end = -1;
  while (idx < body.length) {
    const nextOpen = body.indexOf("<g", idx);
    const nextClose = body.indexOf("</g>", idx);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      idx = nextOpen + 2;
    } else {
      depth--;
      idx = nextClose + 4;
      if (depth === 0) {
        end = idx;
        break;
      }
    }
  }
  if (end === -1) throw new Error(`${id}: unbalanced lp-staff group`);
  const staffChunk = body.slice(start, end);
  const ys = [...staffChunk.matchAll(/translate\([-\d.]+,\s*([-\d.]+)\)/g)]
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  if (ys.length !== 5) throw new Error(`${id}: expected 5 staff lines, got ${ys.length}`);
  const stripped = body.slice(0, start) + body.slice(end);
  return { ys, stripped };
}

/**
 * Normalise a single-note fragment so (0, 0) is (notehead centre X, B4 staff
 * middle line Y), in a shared viewBox that fits every pitch from C4 to F5.
 */
const NOTE_HEAD_HALF_W = 0.652; // LilyPond Emmentaler quarter notehead is 326 * 0.004 = 1.304 wide.
const NOTE_SHARED_VB = [-2.0, -4.5, 4.0, 10.0];

function normaliseSingleNote(frag, id) {
  const { ys, stripped } = extractAndStripStaff(frag.body, id);
  const yMid = ys[2]; // 3rd (middle) staff line = B4
  const headMatch = /<g class="lp-head"><g transform="translate\(([-\d.]+),\s*([-\d.]+)\)">/.exec(
    stripped
  );
  if (!headMatch) throw new Error(`${id}: could not find lp-head`);
  const headX = Number(headMatch[1]) + NOTE_HEAD_HALF_W;
  const headY = Number(headMatch[2]);
  const dx = -headX;
  const dy = -yMid;
  const body = `<g transform="translate(${dx.toFixed(4)}, ${dy.toFixed(4)})">${stripped}</g>`;
  return {
    viewBox: NOTE_SHARED_VB,
    body,
    meta: { headOffsetY: Number((headY - yMid).toFixed(4)) },
  };
}

/** Collect diagnostic metrics (staff Ys, notehead X centres) for scene layout. */
function inspectScene(frag) {
  const staffYs = [];
  const staffRe = /<g class="lp-staff">([\s\S]*?)<\/g>(?=<g class=|$)/g;
  for (const m of frag.body.matchAll(staffRe)) {
    for (const t of m[1].matchAll(/translate\([-\d.]+,\s*([-\d.]+)\)/g)) {
      staffYs.push(Number(t[1]));
    }
  }
  const heads = {};
  const noteRe = /<g class="(lp-[nrl]\d+)"><g transform="translate\(([-\d.]+),\s*([-\d.]+)\)"><path\b/g;
  for (const m of frag.body.matchAll(noteRe)) {
    heads[m[1]] = {
      x: Number((Number(m[2]) + NOTE_HEAD_HALF_W).toFixed(3)),
      y: Number(m[3]),
    };
  }
  return { staffYs, heads };
}

const PX_PER_UNIT = 10;
const PAD = 0.2;

function emitSvg(frag, id, version, pad = PAD) {
  const [vx, vy, vw, vh] = frag.viewBox;
  const padded = [vx - pad, vy - pad, vw + 2 * pad, vh + 2 * pad];
  const viewBox = padded
    .map((n) => (Object.is(n, -0) ? 0 : n).toFixed(4))
    .join(" ");
  const [, , w, h] = padded;
  const width = (w * PX_PER_UNIT).toFixed(1);
  const height = (h * PX_PER_UNIT).toFixed(1);
  return (
    `<!-- GENERATED - do not edit; run \`node scripts/render-game-scenes.mjs\`.\n` +
    `     ${id}, engraved by LilyPond ${version} (svg backend, -dcrop).\n` +
    `     Units are LilyPond staff-spaces; colour follows currentColor. -->\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"` +
    ` width="${width}" height="${height}"` +
    ` fill="currentColor" role="img" aria-hidden="true"` +
    ` preserveAspectRatio="xMidYMid meet">${frag.body}</svg>\n`
  );
}

function main() {
  const version = checkLilypond();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "game-scenes-"));
  try {
    const allJobs = [];
    for (const [id, ly] of Object.entries(SCENES)) {
      const file = path.join(tmp, `${id}.ly`);
      fs.writeFileSync(file, ly);
      allJobs.push({ id, file, kind: "scene" });
    }
    for (const [id, pitchDur] of Object.entries(SINGLE_NOTES)) {
      const file = path.join(tmp, `${id}.ly`);
      fs.writeFileSync(file, lyForSingleNote(pitchDur));
      allJobs.push({ id, file, kind: "note" });
    }

    try {
      execFileSync(
        LILYPOND,
        ["-dbackend=svg", "-dcrop", "-dno-point-and-click", "-o", tmp, ...allJobs.map((j) => j.file)],
        { stdio: ["ignore", "ignore", "pipe"] }
      );
    } catch (err) {
      throw new Error(`lilypond failed:\n${err.stderr?.toString() ?? err.message}`);
    }

    for (const job of allJobs) {
      const raw = fs.readFileSync(path.join(tmp, `${job.id}.cropped.svg`), "utf8");
      const frag = toFragment(raw, job.id);
      if (job.kind === "scene") {
        fs.writeFileSync(path.join(OUT_DIR, `${job.id}.svg`), emitSvg(frag, job.id, version));
        const info = inspectScene(frag);
        console.log(
          `[scene] ${job.id}: viewBox=[${frag.viewBox.map((n) => n.toFixed(3)).join(", ")}]`,
          `staffYs=${JSON.stringify(info.staffYs)}`,
          Object.keys(info.heads).length ? `heads=${JSON.stringify(info.heads)}` : ""
        );
      } else {
        const norm = normaliseSingleNote(frag, job.id);
        fs.writeFileSync(path.join(OUT_DIR, `${job.id}.svg`), emitSvg(norm, job.id, version, 0));
        console.log(`[note]  ${job.id}: headOffsetY=${norm.meta.headOffsetY}`);
      }
    }

    console.log(`\nwrote ${allJobs.length} SVGs to src/assets/svgs/scenes (LilyPond ${version})`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main();
