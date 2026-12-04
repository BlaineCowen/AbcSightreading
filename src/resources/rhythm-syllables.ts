/**
 * Rhythm syllable systems for rhythm-only exercises.
 *
 * A system is data, not code: adding Takadimi, du-de or another counting
 * dialect should mean adding another object here, not touching the generator.
 * The resolver in generateUnison.ts consults these fields in a fixed order -
 * see `rhythmSyllableFor`.
 *
 * Every field may be a plain string or a function of the note's metric context.
 * Kodály needs only strings, because its syllables depend on duration and
 * position *within a beat*: the third sixteenth of a beat is "ti" wherever that
 * beat falls. Counting depends on which beat of the *measure* a note starts on -
 * the same note is "1", "2", "3" or "4" - so its rules are functions.
 */

/** What the beat and slot rules get. Deliberately without `startLabel`, which
 *  does not exist yet at the point those two rules run. */
export type PositionContext = {
  /** 1-based beat of the measure the note starts on. */
  beatNumber: number;
  /** Where the note starts, in 32nd-note units from the barline. */
  offsetInMeasure: number;
  /** One beat, in 32nd-note units (8 for a quarter). */
  beatUnits: number;
  /** Beats in a measure - 4, 3 or 2. Beat numbers wrap at this. */
  beatsPerMeasure: number;
  /** This note, in 32nd-note units. */
  noteLength: number;
  /** Index of this note within its parent pattern rhythm. */
  patternIndex: number;
  rest: boolean;
  /** Beat numbers whose downbeat falls strictly inside this note. Empty for a
   *  note that ends before the next beat. A half note on beat 1 gives [2]. */
  crossedBeats: number[];
};

/** What the sustain, rest and named rules get: the above plus the label the
 *  beat/slot rules produced, so a system can decorate it rather than restate
 *  it. Counting's "1_(2)" and "(1)_(2)" are both that label plus a suffix. */
export type SyllableContext = PositionContext & { startLabel: string };

export type PositionSyllable = string | ((ctx: PositionContext) => string);
export type Syllable = string | ((ctx: SyllableContext) => string);

export function resolveSyllable<C>(
  syllable: string | ((ctx: C) => string),
  ctx: C
): string {
  return typeof syllable === "function" ? syllable(ctx) : syllable;
}

export type SyllableSystem = {
  id: string;
  label: string;
  /** One-line example shown under the picker. */
  hint: string;
  /**
   * Syllables for a whole named rhythm, indexed by the note's patternIndex.
   * Use this for figures whose syllables are idiomatic rather than derivable
   * from duration and position. Checked first, so a system can override
   * anything - including rests inside a named figure.
   */
  byName: Record<string, Syllable[]>;
  /** Syllables for the sixteenth-note slots within one beat. */
  slots: PositionSyllable[];
  /**
   * Simple meter's eighths, on the beat and off it, when they are words of
   * their own (a teacher's "ap-ple" against "wa-ter-mel-on"). Absent: an
   * eighth takes the first or third sixteenth slot.
   */
  eighths?: PositionSyllable[];
  /**
   * Compound meter: the six sixteenth slots of a dotted-quarter beat. Eighths
   * take the first, third and fifth. A system without them - a teacher's own
   * set from before compound meter - is read in Counting there.
   */
  compoundSlots?: PositionSyllable[];
  /** A note that starts on a beat and fills exactly one. */
  beat: PositionSyllable;
  /** A note whose duration carries it past at least one further downbeat. */
  sustain: Syllable;
  /** Any rest. */
  rest: Syllable;
};

export const kodaly: SyllableSystem = {
  id: "kodaly",
  label: "Kodály",
  hint: "ta, ti-ti, ti-ki-ti-ki",
  byName: {
    // Idiomatic figures. The dotted pairs are named rather than derived because
    // their second note lands off the sixteenth grid the slot rule assumes.
    dotEighthSixteenth: ["tim", "ri"],
    // The "(i)" marks where beat two falls, so the second downbeat is felt.
    dotQuarterEighth: ["ta-(i)", "ti"],
    dotHalfQuarter: ["tu-u-u", "ta"],
    // The standard name for the syncopation figure, where the quarter straddles
    // the beat.
    eighthQuarterEighth: ["syn", "co", "pa"],
    // The reverse of dotQuarterEighth. Named rather than derived for the same
    // reason as the others, and for one more: the sustain rule spells a held
    // note by the beats it crosses, not by its length, so deriving this gave
    // "tu-u" - identical to a half note, though this is a beat and a half
    // starting off the beat. The "a" is beat two, landing inside the long note.
    eighthDotQuarter: ["ti", "ti-a"],
  },
  slots: ["ti", "ki", "ti", "ki"],
  compoundSlots: ["ti", "ri", "ti", "ri", "ti", "ri"],
  beat: "ta",
  sustain: (c) => "tu" + "-u".repeat(c.crossedBeats.length),
  rest: "(sh)",
};

/**
 * Held notes and rests spell out the beats they run through, so a student can
 * see where the next downbeat lands inside a long note. The "_" is a separator,
 * not decoration: AbcjsSingle splits on it to redraw each held beat above the
 * beat it actually marks, joined by a rule. Left undecorated the text still
 * reads correctly on its own ("1_(2)_(3)").
 *
 * The beats a note is held through are in parentheses, as they are counted
 * but not sung: a half note is "1_(2)", a dotted half "1_(2)_(3)" (Blaine,
 * 8 October 2026; they were bare, "1_2"). A rest is in parentheses from its
 * first beat, "(3)_(4)", since nothing sounds at all.
 */
const heldBeats = (c: SyllableContext) => c.crossedBeats.map((n) => `_(${n})`).join("");

export const counting: SyllableSystem = {
  id: "counting",
  label: "Counting",
  hint: "1 2 & 3 e & a 4; 6/8: 1 la li",
  // Nothing to name: the positional rules already produce the standard count
  // for every figure, the dotted pairs and the syncopation included.
  byName: {},
  slots: [(c) => String(c.beatNumber), "e", "&", "a"],
  // Eastman: 1 la li, and 1 ta la ta li ta in sixteenths.
  compoundSlots: [(c) => String(c.beatNumber), "ta", "la", "ta", "li", "ta"],
  beat: (c) => String(c.beatNumber),
  sustain: (c) => c.startLabel + heldBeats(c),
  // A rest is counted silently, which is what the parentheses mean.
  rest: (c) => `(${c.startLabel})` + heldBeats(c),
};

/** The ids the client may ask for. Only this string crosses the wire, so keep
 *  the union and the registry together - adding a system to one without the
 *  other is then a type error rather than a silent fall back to Kodály. */
export type SyllableSystemId = "kodaly" | "counting";

export const syllableSystems: Record<SyllableSystemId, SyllableSystem> = {
  kodaly,
  counting,
};

export function isSyllableSystemId(value: unknown): value is SyllableSystemId {
  return typeof value === "string" && value in syllableSystems;
}

export const defaultSyllableSystem = kodaly;

// ── A teacher's own syllables ────────────────────────────────────────────────
//
// Kodály is taught in many dialects - ta-a or tu-u, ti-ti or ti-ka, "sh" or
// "rest" - and a class reads best in the words its teacher uses. So a director
// can keep their own set on their account: the same shape as Kodály (a beat, the
// four sixteenth positions, a held note, a rest, and the figures named whole),
// with their words. It is plain data, so it crosses the wire with the exercise
// where a SyllableSystem, which holds functions, cannot.

/** The id a page asks for to get the teacher's own set. */
export const CUSTOM_SYLLABLE_ID = "custom";

/** The figures a set names whole, and how many notes each has. */
export const NAMED_FIGURES = {
  dotQuarterEighth: 2,
  dotHalfQuarter: 2,
  eighthQuarterEighth: 3,
  eighthDotQuarter: 2,
  dotEighthSixteenth: 2,
} as const;
export type NamedFigure = keyof typeof NAMED_FIGURES;

/**
 * The beat-long figures that mix eighths and sixteenths. A set may name them
 * whole (Blaine: "wa-ter-ap" for 16-16-8); left out, each note takes its eighth
 * or sixteenth word by where it falls in the beat.
 */
export const MIXED_FIGURES = {
  eighthSixteenthSixteenth: 3,
  sixteenthSixteenthEighth: 3,
  sixteenthEighthSixteenth: 3,
} as const;
export type MixedFigure = keyof typeof MIXED_FIGURES;

export type CustomSyllables = {
  /** A note that starts on a beat and fills it: the quarter. */
  beat: string;
  /** The four sixteenth positions of a beat. Eighths take the first and third, unless `eighths` says otherwise. */
  slots: [string, string, string, string];
  /** Eighths' own words, on the beat and off it ("ap", "ple"). Absent: the first and third sixteenth. */
  eighths?: [string, string];
  /** Compound meter's six sixteenths of a dotted-quarter beat. Absent: read in Counting. */
  compoundSlots?: [string, string, string, string, string, string];
  /** A held note: this, then `holdEach` once per further beat it runs through. */
  holdStart: string;
  /** May be empty, for systems that do not voice the held beats. */
  holdEach: string;
  rest: string;
  /** The named figures, and any mixed ones the teacher has named too (absent: worked out note by note). */
  named: Record<NamedFigure, string[]> & Partial<Record<MixedFigure, string[]>>;
  /**
   * "counting": a teacher's own Counting (the account page's Counting tab,
   * 3 December 2026, from a teacher asking for 1-and, 2-and). Every note on a
   * beat says the beat's number, so `beat`, `holdStart` and the first of
   * `slots`, `eighths` and `compoundSlots` are not used; the words off the
   * beat are the teacher's ("e & a"), figures are never named whole, and held
   * notes and rests can be counted the way built-in Counting does. Absent:
   * a Kodály-shaped set, as before.
   */
  kind?: "counting";
  /** Counting only: a held note's further beats as "_(2)", Counting's way (else `holdEach` per beat). */
  holdCount?: boolean;
  /** Counting only: a rest as "(1)", counted silently (else `rest`). */
  restCount?: boolean;
};

export const MAX_SYLLABLE_LENGTH = 12;
/**
 * What a syllable may not contain. It is written into an ABC annotation, so no
 * quote or backslash; "_" is how the page splits a held note's beats; "%" starts
 * an ABC comment; and a syllable is one word under one note, so no spaces.
 */
const SYLLABLE = /^[^\s"\\_%|]+$/;

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

function checkSyllable(value: unknown, what: string, allowEmpty = false): Checked<string> {
  if (typeof value !== "string") return { ok: false, error: `${what} is missing.` };
  const s = value.trim();
  if (!s) return allowEmpty ? { ok: true, value: "" } : { ok: false, error: `${what} is empty.` };
  if (s.length > MAX_SYLLABLE_LENGTH) {
    return { ok: false, error: `${what} is longer than ${MAX_SYLLABLE_LENGTH} characters.` };
  }
  if (!SYLLABLE.test(s)) {
    return { ok: false, error: `${what} can't contain spaces or " \\ _ % |.` };
  }
  return { ok: true, value: s };
}

/** A whole set as saved or sent, checked field by field. */
export function checkCustomSyllables(value: unknown): Checked<CustomSyllables> {
  if (typeof value !== "object" || value === null) return { ok: false, error: "Expected a set of syllables." };
  const v = value as Record<string, any>;
  const fields: [keyof CustomSyllables, string, boolean][] = [
    ["beat", "The quarter note", false],
    ["holdStart", "The held note", false],
    ["holdEach", "The held beat", true],
    ["rest", "The rest", false],
  ];
  const out: Partial<CustomSyllables> = {};
  for (const [key, what, allowEmpty] of fields) {
    const c = checkSyllable(v[key], what, allowEmpty);
    if (!c.ok) return c;
    (out as any)[key] = c.value;
  }
  if (!Array.isArray(v.slots) || v.slots.length !== 4) return { ok: false, error: "Expected four sixteenth syllables." };
  const slots: string[] = [];
  for (let i = 0; i < 4; i++) {
    const c = checkSyllable(v.slots[i], `Sixteenth ${i + 1}`);
    if (!c.ok) return c;
    slots.push(c.value);
  }
  out.slots = slots as CustomSyllables["slots"];
  // Optional, like the compound row: both empty (or none) means "the first
  // and third sixteenth", as before eighths had words of their own.
  const eighthsRaw = v.eighths;
  if (eighthsRaw !== undefined && eighthsRaw !== null) {
    if (!Array.isArray(eighthsRaw) || eighthsRaw.length !== 2 || eighthsRaw.some((s) => typeof s !== "string")) {
      return { ok: false, error: "Expected two eighth-note syllables." };
    }
    if (eighthsRaw.some((s) => s.trim() !== "")) {
      const eighths: string[] = [];
      for (let i = 0; i < 2; i++) {
        const c = checkSyllable(eighthsRaw[i], i === 0 ? "The eighth on the beat" : "The eighth off the beat");
        if (!c.ok) {
          return { ok: false, error: eighthsRaw[i].trim() === "" ? `${c.error} Fill both eighths, or leave both empty.` : c.error };
        }
        eighths.push(c.value);
      }
      out.eighths = eighths as CustomSyllables["eighths"];
    }
  }
  // Optional. Six empty fields, or none at all, mean "read compound meter in
  // Counting"; a row is used only when all six are filled.
  const compoundRaw = v.compoundSlots;
  if (compoundRaw !== undefined && compoundRaw !== null) {
    if (!Array.isArray(compoundRaw) || compoundRaw.length !== 6) {
      return { ok: false, error: "Expected six compound syllables." };
    }
    if (compoundRaw.some((s) => typeof s !== "string")) {
      return { ok: false, error: "Compound syllables must be text." };
    }
    if (compoundRaw.some((s) => s.trim() !== "")) {
      const compound: string[] = [];
      for (let i = 0; i < 6; i++) {
        const c = checkSyllable(compoundRaw[i], `Compound sixteenth ${i + 1}`);
        if (!c.ok) {
          // The fill-all-six advice is for a half-filled row, not for a
          // syllable that is itself malformed.
          const halfFilled = compoundRaw[i].trim() === "";
          return {
            ok: false,
            error: halfFilled
              ? `${c.error} Fill all six compound syllables, or leave them all empty to read 6/8 in Counting.`
              : c.error,
          };
        }
        compound.push(c.value);
      }
      out.compoundSlots = compound as CustomSyllables["compoundSlots"];
    }
  }
  // A Counting set names no figure whole: every figure is counted by position.
  if (v.kind === "counting") {
    out.kind = "counting";
    if (v.holdCount === true) out.holdCount = true;
    if (v.restCount === true) out.restCount = true;
    out.named = {} as CustomSyllables["named"];
    return { ok: true, value: out as CustomSyllables };
  }
  const named = {} as CustomSyllables["named"];
  for (const [figure, count] of Object.entries(NAMED_FIGURES) as [NamedFigure, number][]) {
    const list = v.named?.[figure];
    if (!Array.isArray(list) || list.length !== count) {
      return { ok: false, error: `Expected ${count} syllables for ${figure}.` };
    }
    named[figure] = [];
    for (let i = 0; i < count; i++) {
      const c = checkSyllable(list[i], `Note ${i + 1} of ${figure}`);
      if (!c.ok) return c;
      named[figure].push(c.value);
    }
  }
  // The mixed figures: each optional, all of its notes or none.
  for (const [figure, count] of Object.entries(MIXED_FIGURES) as [MixedFigure, number][]) {
    const list = v.named?.[figure];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list) || list.length !== count || list.some((s) => typeof s !== "string")) {
      return { ok: false, error: `Expected ${count} syllables for ${figure}.` };
    }
    if (list.every((s: string) => s.trim() === "")) continue;
    named[figure] = [];
    for (let i = 0; i < count; i++) {
      const c = checkSyllable(list[i], `Note ${i + 1} of ${figure}`);
      if (!c.ok) {
        return { ok: false, error: list[i].trim() === "" ? `${c.error} Fill all ${count}, or leave them all empty.` : c.error };
      }
      named[figure]!.push(c.value);
    }
  }
  out.named = named;
  return { ok: true, value: out as CustomSyllables };
}

/**
 * What a teacher keeps (3 December 2026: "Mine" became two tabs): their own
 * Syllables (a Kodály-shaped set: Kodály, Takadimi, food words) and their own
 * Counting, either or both. The Unison page's Kodály and Counting buttons each
 * read the teacher's version when there is one. Stored in the same field as
 * the one set before it, so a set saved the old way is their Syllables.
 */
export type SyllablePrefs = { syllables?: CustomSyllables; counting?: CustomSyllables };

/** Saved or sent preferences, in either shape, checked. Empty is null. */
export function checkSyllablePrefs(value: unknown): Checked<SyllablePrefs | null> {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "object") return { ok: false, error: "Expected your syllables." };
  const v = value as Record<string, unknown>;
  // The old shape: one set. A Counting one only ever existed on dev, for a day.
  if ("slots" in v) {
    const one = checkCustomSyllables(v);
    if (!one.ok) return one;
    return { ok: true, value: one.value.kind === "counting" ? { counting: one.value } : { syllables: one.value } };
  }
  const out: SyllablePrefs = {};
  if (v.syllables != null) {
    const c = checkCustomSyllables(v.syllables);
    if (!c.ok) return c;
    if (c.value.kind === "counting") return { ok: false, error: "Your Syllables set is a Counting set." };
    out.syllables = c.value;
  }
  if (v.counting != null) {
    const c = checkCustomSyllables(v.counting);
    if (!c.ok) return c;
    if (c.value.kind !== "counting") return { ok: false, error: "Your Counting set is not a Counting set." };
    out.counting = c.value;
  }
  return { ok: true, value: out.syllables || out.counting ? out : null };
}

/**
 * The teacher's set behind a system id: Counting's for "counting", their
 * Syllables for "kodaly" and for "custom" (what "Mine" was, still in old
 * links and saved settings).
 */
export function prefsSetFor(prefs: unknown, id: unknown): CustomSyllables | null {
  const checked = checkSyllablePrefs(prefs);
  if (!checked.ok || !checked.value) return null;
  return (id === "counting" ? checked.value.counting : checked.value.syllables) ?? null;
}

/** A set as a working system, for the resolver. */
export function customSyllableSystem(c: CustomSyllables): SyllableSystem {
  if (c.kind === "counting") return customCountingSystem(c);
  return {
    id: CUSTOM_SYLLABLE_ID,
    label: "Mine",
    hint: `${c.beat}, ${(c.eighths ?? [c.slots[0], c.slots[2]]).join("-")}, ${c.slots.join("-")}`,
    byName: { ...c.named } as Record<string, string[]>,
    slots: [...c.slots],
    ...(c.eighths ? { eighths: [...c.eighths] } : {}),
    ...(c.compoundSlots ? { compoundSlots: [...c.compoundSlots] } : {}),
    beat: c.beat,
    sustain: (ctx) => c.holdStart + c.holdEach.repeat(ctx.crossedBeats.length),
    rest: c.rest,
  };
}

/** A teacher's own Counting: built-in Counting's numbers, with their words off the beat. */
function customCountingSystem(c: CustomSyllables): SyllableSystem {
  const number = (ctx: PositionContext) => String(ctx.beatNumber);
  const held = (ctx: SyllableContext) => (c.holdCount ? heldBeats(ctx) : c.holdEach.repeat(ctx.crossedBeats.length));
  const off = c.eighths?.[1] ?? c.slots[2];
  return {
    id: CUSTOM_SYLLABLE_ID,
    label: "Mine",
    hint: `1 ${off} 2 ${c.slots[1]} ${c.slots[2]} ${c.slots[3]}`,
    byName: {},
    slots: [number, c.slots[1], c.slots[2], c.slots[3]],
    ...(c.eighths ? { eighths: [number, c.eighths[1]] } : {}),
    ...(c.compoundSlots ? { compoundSlots: [number, ...c.compoundSlots.slice(1)] } : {}),
    beat: number,
    sustain: (ctx) => ctx.startLabel + held(ctx),
    rest: (ctx) => (c.restCount ? `(${ctx.startLabel})` + heldBeats(ctx) : c.rest),
  };
}

/** Built-in Counting as a set to edit from: the Counting tab's starting point. */
export const countingTemplate: CustomSyllables = {
  kind: "counting",
  beat: "1",
  slots: ["1", "e", "&", "a"],
  compoundSlots: ["1", "ta", "la", "ta", "li", "ta"],
  holdStart: "1",
  holdEach: "",
  holdCount: true,
  rest: "rest",
  restCount: true,
  named: {} as CustomSyllables["named"],
};

/**
 * Places to start from. The first is exactly what the app writes as Kodály -
 * tests/unit/custom-syllables.test.ts holds it to that - and the rest are the
 * common dialects, to be edited from rather than trusted as any one method's
 * canon.
 */
export const syllableTemplates: { id: string; label: string; syllables: CustomSyllables }[] = [
  {
    id: "kodaly",
    label: "Kodály, as the app writes it (tu-u, ti-ki)",
    syllables: {
      beat: "ta",
      slots: ["ti", "ki", "ti", "ki"],
      compoundSlots: ["ti", "ri", "ti", "ri", "ti", "ri"],
      holdStart: "tu",
      holdEach: "-u",
      rest: "(sh)",
      named: {
        dotQuarterEighth: ["ta-(i)", "ti"],
        dotHalfQuarter: ["tu-u-u", "ta"],
        eighthQuarterEighth: ["syn", "co", "pa"],
        eighthDotQuarter: ["ti", "ti-a"],
        dotEighthSixteenth: ["tim", "ri"],
      },
    },
  },
  {
    id: "kodaly-ta-a",
    label: "Kodály with ta-a and ti-ka",
    syllables: {
      beat: "ta",
      slots: ["ti", "ka", "ti", "ka"],
      compoundSlots: ["ti", "ka", "ti", "ka", "ti", "ka"],
      holdStart: "ta",
      holdEach: "-a",
      rest: "rest",
      named: {
        dotQuarterEighth: ["ta-i", "ti"],
        dotHalfQuarter: ["ta-a-a", "ta"],
        eighthQuarterEighth: ["syn", "co", "pa"],
        eighthDotQuarter: ["ti", "ta-i"],
        dotEighthSixteenth: ["tim", "ka"],
      },
    },
  },
  {
    id: "takadimi",
    label: "Takadimi",
    syllables: {
      beat: "ta",
      slots: ["ta", "ka", "di", "mi"],
      compoundSlots: ["ta", "va", "ki", "di", "da", "ma"],
      holdStart: "ta",
      holdEach: "",
      rest: "(ta)",
      named: {
        dotQuarterEighth: ["ta", "di"],
        dotHalfQuarter: ["ta", "ta"],
        eighthQuarterEighth: ["ta", "di", "di"],
        eighthDotQuarter: ["ta", "di"],
        dotEighthSixteenth: ["ta", "mi"],
      },
    },
  },
  {
    id: "gordon",
    label: "Gordon (du, du-de)",
    syllables: {
      beat: "du",
      slots: ["du", "ta", "de", "ta"],
      compoundSlots: ["du", "ta", "da", "ta", "di", "ta"],
      holdStart: "du",
      holdEach: "",
      rest: "(du)",
      named: {
        dotQuarterEighth: ["du", "de"],
        dotHalfQuarter: ["du", "du"],
        eighthQuarterEighth: ["du", "de", "de"],
        eighthDotQuarter: ["du", "de"],
        dotEighthSixteenth: ["du", "ta"],
      },
    },
  },
];
