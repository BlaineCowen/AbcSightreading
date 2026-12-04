/**
 * Do a worksheet's syllables or note names name the notes it prints? Worked out here
 * from the ABC alone, the generator's solfège code not used: each note's
 * syllable from its letter, octave marks, accidental (bar-scoped, as ABC
 * reads it) and the key signature, in movable do with la-based minor (the
 * site's default). Used by tests/unit/worksheets.test.ts and
 * scripts/check-worksheets.ts.
 */
import { exerciseParam, unpackExercise, PAGE_FOR } from "../src/lib/exercise-link";
import { assembleUnisonAbc } from "../src/lib/generateUnison";
import { renderChoral } from "../src/lib/generateChoral";
import { forPaper } from "../src/lib/worksheets";

const LETTERS = "CDEFGAB";
const SEMI = [0, 2, 4, 5, 7, 9, 11];
const SOLFA = ["do", "re", "mi", "fa", "so", "la", "ti"];
/** Chromatic syllables: raised (+1) and lowered (-1) forms of each degree. */
const RAISED: Record<string, string> = { do: "di", re: "ri", fa: "fi", so: "si", la: "li" };
const LOWERED: Record<string, string> = { re: "ra", mi: "me", so: "se", la: "le", ti: "te" };
const SHARPS = "FCGDAEB";
const FLATS = "BEADGCF";
const MAJOR_SIG: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
};

/** The major key whose do a key sings on: the key itself, or a minor key's relative major. */
function doOf(key: string): { letter: number; semi: number; sig: number } {
  const m = /^([A-G])([#b]?)(m?)$/.exec(key.trim());
  if (!m) throw new Error(`Key ${key}?`);
  let letter = LETTERS.indexOf(m[1]);
  let semi = (SEMI[letter] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
  if (m[3]) {
    letter = (letter + 2) % 7;
    semi = (semi + 3) % 12;
  }
  const name = Object.keys(MAJOR_SIG).find((k) => LETTERS.indexOf(k[0]) === letter && (SEMI[letter] + (k[1] === "#" ? 1 : k[1] === "b" ? -1 : 0) + 12) % 12 === semi);
  if (!name) throw new Error(`No major key for ${key}`);
  return { letter, semi, sig: MAJOR_SIG[name] };
}

function signatureAlter(sig: number, letter: number): number {
  const L = LETTERS[letter];
  if (sig > 0) return SHARPS.slice(0, sig).includes(L) ? 1 : 0;
  if (sig < 0) return FLATS.slice(0, -sig).includes(L) ? -1 : 0;
  return 0;
}

/** The syllable a note sings, from its letter and its sounding alteration. */
export function syllableFor(key: string, letter: number, alter: number): string {
  const d = doOf(key);
  const degree = (letter - d.letter + 7) % 7;
  const want = (d.semi + SEMI[degree]) % 12; // the scale's own note on this letter
  const actual = (SEMI[letter] + alter + 12) % 12;
  const diff = ((actual - want + 18) % 12) - 6;
  const base = SOLFA[degree];
  if (diff === 0) return base;
  if (diff === 1) return RAISED[base] ?? `${base}+`;
  if (diff === -1) return LOWERED[base] ?? `${base}-`;
  return `${base}${diff > 0 ? "+" : ""}${diff}`;
}

const NOTE = /(\^\^|\^|__|_|=)?([A-Ga-g])[,']*\d*(?:\/\d*)?|[zx]\d*(?:\/\d*)?/g;

/** A note's name as the sheet prints it: the letter and its sounding accidental (none for a natural). */
export function nameFor(letter: number, alter: number): string {
  return LETTERS[letter] + (alter === 1 ? "♯" : alter === -1 ? "♭" : alter === 2 ? "𝄪" : alter === -2 ? "𝄫" : "");
}

/**
 * The syllables (or names) each voice's notes call for, against the w: lines
 * printed, voice by voice. `kind` is what the sheet prints under the notes.
 */
export function checkAnswerKey(abc: string, kind: "solfege" | "names" = "solfege"): string[] {
  const problems: string[] = [];
  const lines = abc.split("\n");
  const keyLine = lines.find((l) => /^K:/.test(l));
  if (!keyLine) return ["no K: line"];
  const key = keyLine.replace(/^K:\s*/, "").split(/\s+/)[0];
  const { sig } = doOf(key);

  let voice = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^[A-Za-z]:/.test(line) || line.startsWith("%") || !/[A-Ga-gz]/.test(line)) continue;
    voice++;
    const lyric = lines[i + 1]?.startsWith("w:") ? lines[i + 1].slice(2).trim().split(/\s+/).filter((t) => t && t !== "|") : null;
    if (!lyric) {
      problems.push(`voice ${voice}: no w: line`);
      continue;
    }
    const body = line
      .replace(/^\[V:[^\]]*\]/, "")
      .replace(/![^!]*!/g, "")
      .replace(/"[^"]*"/g, "");
    const expected: string[] = [];
    // A note tied from the one before is held, not sung again: the lyric prints "_" for it.
    let tiedIn = false;
    for (const bar of body.split("|")) {
      const held = new Map<string, number>(); // accidentals carry to the bar's end, per letter and octave
      for (const m of bar.matchAll(NOTE)) {
        if (!m[2]) {
          tiedIn = false;
          continue; // a rest sings nothing
        }
        const token = m[0];
        const tiesOn = bar[(m.index ?? 0) + token.length] === "-";
        if (tiedIn) {
          expected.push("_");
          tiedIn = tiesOn;
          continue;
        }
        tiedIn = tiesOn;
        const letter = LETTERS.indexOf(m[2].toUpperCase());
        const octave = token.replace(/[^,']/g, "") + (m[2] === m[2].toLowerCase() ? "lo" : "up");
        const id = `${m[2].toUpperCase()}${octave}`;
        const acc = m[1];
        if (acc) held.set(id, acc === "^" ? 1 : acc === "^^" ? 2 : acc === "_" ? -1 : acc === "__" ? -2 : 0);
        const alter = held.has(id) ? held.get(id)! : signatureAlter(sig, letter);
        expected.push(kind === "names" ? nameFor(letter, alter) : syllableFor(key, letter, alter));
      }
    }
    if (expected.length !== lyric.length) {
      problems.push(`voice ${voice}: ${expected.length} notes, ${lyric.length} syllables`);
      continue;
    }
    expected.forEach((s, k) => {
      if (s !== lyric[k]) problems.push(`voice ${voice} note ${k + 1}: printed ${lyric[k]}, the note is ${s}`);
    });
  }
  if (!voice) problems.push("no music");
  return problems;
}

/** The same exercise without its lyric lines: what the student sheet must be. */
export const withoutLyrics = (abc: string) => abc.split("\n").filter((l) => !l.startsWith("w:")).join("\n");


/** The music lines alone: headers and comments dropped, so a link's notes compare with a sheet's. */
const musicOf = (abc: string) => abc.split("\n").filter((l) => l.trim() && !/^[A-Za-z]:|^%/.test(l)).join("\n");

/**
 * Does a worksheet QR link open the notes the sheet prints? Unpacks the link
 * as the practice page does and writes it again the way the sheet was written.
 */
export async function checkLink(href: string, sheetAbc: string, origin?: string): Promise<string[]> {
  const url = new URL(href);
  const value = exerciseParam(url.hash);
  if (!value) return ["no #ex= in the link"];
  if (origin && url.origin !== origin) return [`link goes to ${url.origin}, not ${origin}`];
  const opened = await unpackExercise(value);
  if (!opened.ok) return [`link does not open: ${opened.problem}`];
  if (url.pathname !== PAGE_FOR[opened.exercise.kind]) return [`a ${opened.exercise.kind} exercise linked to ${url.pathname}`];
  const again = opened.exercise.kind === "unison"
    ? assembleUnisonAbc(opened.exercise.score, { showSolfege: false, showRhythmSyllables: false })
    : renderChoral(opened.exercise.result.exercise!, { lyrics: null, chordSymbols: false });
  return musicOf(forPaper(again)) === musicOf(sheetAbc) ? [] : ["the link's notes differ from the sheet's"];
}
