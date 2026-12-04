<script lang="ts">
  import { onMount } from "svelte";
  import {
    checkCustomSyllables,
    customSyllableSystem,
    countingTemplate,
    syllableTemplates,
    NAMED_FIGURES,
    MIXED_FIGURES,
    type CustomSyllables,
    type MixedFigure,
    type NamedFigure,
  } from "../resources/rhythm-syllables";
  import { syllablesForFigure } from "../lib/generateUnison";
  import { selectableCompoundRhythms, selectableRhythms } from "../lib/selectable-rhythms";
  import { rhythmLabel } from "../lib/rhythm-labels";
  import { mySyllables, syllablesAvailable, loadMySyllables, saveMySyllables } from "../lib/syllable-prefs";

  /**
   * A teacher's own rhythm syllables, on the account page. Start from a
   * template, change the words, and every figure's syllables show beside it as
   * the exercises will print them - worked out by the same code, so the
   * preview cannot drift from the page.
   */

  const svgs = import.meta.glob("../assets/svgs/*.svg", { as: "raw", eager: true }) as Record<string, string>;
  const svgFor = (name: string) => svgs[`../assets/svgs/${name}.svg`] ?? "";

  const clone = (c: CustomSyllables): CustomSyllables => JSON.parse(JSON.stringify(c));
  /** One spelling of a set, whatever order its fields came back from the server in. */
  const canonical = (c: unknown) => {
    const checked = checkCustomSyllables(c);
    return checked.ok ? JSON.stringify(checked.value) : JSON.stringify(c);
  };

  type CompoundRow = [string, string, string, string, string, string];
  /**
   * The optional rows are always present while editing, empty where unused:
   * the checker drops an empty row, so an empty one saves as "work it out".
   */
  type Draft = Omit<CustomSyllables, "compoundSlots" | "eighths" | "named"> & {
    compoundSlots: CompoundRow;
    eighths: [string, string];
    named: Record<NamedFigure | MixedFigure, string[]>;
  };
  /** Counting's compound words, shown in the empty fields. */
  const COUNTING_COMPOUND = ["1", "ta", "la", "ta", "li", "ta"];
  const withCompoundRow = (c: CustomSyllables): Draft => ({
    ...c,
    compoundSlots: c.compoundSlots ? ([...c.compoundSlots] as CompoundRow) : ["", "", "", "", "", ""],
    eighths: c.eighths ? [...c.eighths] : ["", ""],
    named: {
      ...(c.named as Record<NamedFigure, string[]>),
      ...(Object.fromEntries(
        (Object.entries(MIXED_FIGURES) as [MixedFigure, number][]).map(([f, n]) => [f, c.named[f] ? [...c.named[f]!] : Array(n).fill("")])
      ) as Record<MixedFigure, string[]>),
    },
  });

  let draft: Draft = withCompoundRow(clone(syllableTemplates[0].syllables));
  let loaded = false;
  let problem = "";
  let notice = "";
  let busy = false;

  /**
   * Two tabs, one saved set (Blaine, 3 December 2026): Kodály for a set in
   * Kodály's shape, Counting for the teacher's own Counting (the beat's number
   * on every beat, their words off it). A teacher keeps one of each, and the
   * Unison page's two buttons read them.
   */
  type Tab = "kodaly" | "counting";
  let tab: Tab = "kodaly";
  type CountDraft = {
    words: [string, string, string];
    compound: [string, string, string, string, string];
    held: "count" | "word" | "none";
    holdWord: string;
    rest: "count" | "word";
    restWord: string;
  };
  const toCountDraft = (c: CustomSyllables): CountDraft => ({
    words: [c.slots[1], c.slots[2], c.slots[3]],
    compound: c.compoundSlots ? (c.compoundSlots.slice(1) as CountDraft["compound"]) : ["", "", "", "", ""],
    held: c.holdCount ? "count" : c.holdEach ? "word" : "none",
    holdWord: c.holdEach || "-e",
    rest: c.restCount ? "count" : "word",
    restWord: c.restCount ? "(sh)" : c.rest,
  });
  const fromCountDraft = (d: CountDraft) => ({
    kind: "counting" as const,
    beat: "1",
    holdStart: "1",
    slots: ["1", ...d.words],
    eighths: ["", ""],
    compoundSlots: d.compound.every((w) => !w.trim()) ? ["", "", "", "", "", ""] : ["1", ...d.compound],
    holdEach: d.held === "word" ? d.holdWord : "",
    holdCount: d.held === "count",
    rest: d.rest === "word" ? d.restWord : "rest",
    restCount: d.rest === "count",
    named: {},
  });
  let countDraft: CountDraft = toCountDraft(countingTemplate);
  /** Counting's own compound words, shown faintly in the empty fields. */
  const COUNT_COMPOUND = ["ta", "la", "ta", "li", "ta"];

  /**
   * Beamed notes drawn here, not the rhythm pictures, so each sits exactly
   * over its box: `at` are the columns (of `cols`, 56px each) holding a note.
   */
  const COL = 56;
  function notesSvg(at: number[], cols: number, beams: 1 | 2): string {
    const stems = at.map((c) => c * COL + COL / 2 + 5.4);
    const heads = at
      .map((c) => `<ellipse cx="${c * COL + COL / 2}" cy="34" rx="6.6" ry="4.7" transform="rotate(-20 ${c * COL + COL / 2} 34)" fill="currentColor"/>`)
      .join("");
    const stemLines = stems.map((x) => `<line x1="${x}" y1="33" x2="${x}" y2="5" stroke="currentColor" stroke-width="1.6"/>`).join("");
    const beamRects = Array.from({ length: beams }, (_, b) =>
      `<rect x="${stems[0] - 0.8}" y="${4 + b * 7}" width="${stems[stems.length - 1] - stems[0] + 1.6}" height="4.2" fill="currentColor"/>`
    ).join("");
    return `<svg width="${cols * COL}" height="42" viewBox="0 0 ${cols * COL} 42">${heads}${stemLines}${beamRects}</svg>`;
  }

  /** Compound eighths take the first, third and fifth sixteenth's word. */
  $: compoundEighths = (() => {
    const own = countDraft.compound.some((w) => w.trim());
    const words = own ? countDraft.compound : COUNT_COMPOUND;
    return ["1", words[1] || "?", words[3] || "?"];
  })();

  /** A few figures read live under each row, so a teacher sees where each word lands. */
  const DOTTED_COMPOUND = {
    name: "dotEighthSixteenthEighthCompound",
    meterKind: "compound",
    meterValue: [0.1875, 0.0625, 0.125],
    abcValue: ["6", "2", "4"],
  } as unknown as (typeof selectableCompoundRhythms)[number];
  const SIMPLE_EXAMPLES: [string, string][] = [
    ["eighthEighth", "Two eighths"],
    ["dotEighthSixteenth", "Dotted eighth, sixteenth"],
    ["eighthSixteenthSixteenth", "Eighth, two sixteenths"],
    ["sixteenthSixteenthEighth", "Two sixteenths, eighth"],
  ];
  const COMPOUND_EXAMPLES: [string, string][] = [
    ["quarterEighth", "Quarter, eighth"],
    ["eighthTwoSixteenthsEighth", "Eighth, two sixteenths, eighth"],
    ["quarterTwoSixteenths", "Quarter, two sixteenths"],
  ];
  $: examples = (() => {
    if (tab !== "counting" || !system) return { simple: [], compound: [] };
    const read = (r: (typeof selectableRhythms)[number] | undefined, label: string) =>
      r ? [{ label, words: syllablesForFigure(r, system!).join(" ") }] : [];
    return {
      simple: SIMPLE_EXAMPLES.flatMap(([n, l]) => read(selectableRhythms.find((r) => r.name === n), l)),
      compound: [
        ...read(DOTTED_COMPOUND, "Dotted eighth, sixteenth, eighth"),
        ...COMPOUND_EXAMPLES.flatMap(([n, l]) => read(selectableCompoundRhythms.find((r) => r.name === n), l)),
      ],
    };
  })();

  const TABS: [Tab, string][] = [["kodaly", "Syllables"], ["counting", "Counting"]];
  function pickTab(t: Tab) {
    tab = t;
    notice = "";
  }
  function tabKeys(e: KeyboardEvent) {
    const i = TABS.findIndex(([t]) => t === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    pickTab(TABS[(next + TABS.length) % TABS.length][0]);
    (document.getElementById(`syl-tab-${tab}`) as HTMLElement | null)?.focus();
  }

  const NAMED_ROWS: [NamedFigure, string][] = [
    ["dotQuarterEighth", "Dotted quarter, eighth"],
    ["dotHalfQuarter", "Dotted half, quarter"],
    ["eighthQuarterEighth", "Syncopation: eighth, quarter, eighth"],
    ["eighthDotQuarter", "Eighth, dotted quarter"],
    ["dotEighthSixteenth", "Dotted eighth, sixteenth"],
  ];

  const MIXED_ROWS: [MixedFigure, string][] = [
    ["eighthSixteenthSixteenth", "Eighth, two sixteenths"],
    ["sixteenthSixteenthEighth", "Two sixteenths, eighth"],
    ["sixteenthEighthSixteenth", "Sixteenth, eighth, sixteenth"],
  ];

  onMount(async () => {
    try {
      await loadMySyllables();
      if ($mySyllables?.syllables) draft = withCompoundRow(clone($mySyllables.syllables));
      if ($mySyllables?.counting) countDraft = toCountDraft($mySyllables.counting);
      // Open on the one they have, when it is only Counting.
      if ($mySyllables?.counting && !$mySyllables.syllables) tab = "counting";
    } catch (e) {
      problem = "Could not load your syllables: " + (e instanceof Error ? e.message : "unknown error");
    }
    loaded = true;
  });

  $: checked = checkCustomSyllables(tab === "counting" ? fromCountDraft(countDraft) : draft);
  $: system = checked.ok ? customSyllableSystem(checked.value) : null;
  /** What each mixed figure reads as when left empty: the set without its mixed names. */
  $: worked = (() => {
    if (!checked.ok) return {} as Record<string, string[]>;
    const named = { ...checked.value.named };
    for (const f of Object.keys(MIXED_FIGURES)) delete (named as Record<string, unknown>)[f];
    const plain = customSyllableSystem({ ...checked.value, named });
    return Object.fromEntries(
      selectableRhythms.filter((r) => r.name in MIXED_FIGURES).map((r) => [r.name, syllablesForFigure(r, plain)])
    ) as Record<string, string[]>;
  })();
  $: preview = system
    ? selectableRhythms.map((r) => ({ name: r.name, label: rhythmLabel(r.name), syllables: syllablesForFigure(r, system!) }))
    : [];
  $: compoundPreview = system
    ? selectableCompoundRhythms.map((r) => ({ name: r.name, label: rhythmLabel(r.name), syllables: syllablesForFigure(r, system!) }))
    : [];
  /** This tab's saved set, if the teacher has one. */
  $: savedSet = tab === "counting" ? $mySyllables?.counting : $mySyllables?.syllables;
  $: dirty = tab === "counting"
    ? canonical(fromCountDraft(countDraft)) !== canonical(savedSet ?? countingTemplate)
    : canonical(draft) !== canonical(savedSet ?? syllableTemplates[0].syllables);
  $: hasSaved = !!savedSet;

  function startFrom(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value;
    (e.currentTarget as HTMLSelectElement).value = "";
    const t = syllableTemplates.find((t) => t.id === id);
    if (!t) return;
    if (dirty && !confirm(`Replace what you have with ${t.label}?`)) return;
    draft = withCompoundRow(clone(t.syllables));
    notice = "";
  }

  async function save() {
    if (!checked.ok) return;
    busy = true;
    problem = notice = "";
    try {
      await saveMySyllables({ ...($mySyllables ?? {}), [tab === "counting" ? "counting" : "syllables"]: checked.value });
      notice = tab === "counting"
        ? "Saved. Counting on the Unison page now reads with your words."
        : "Saved. Syllables on the Unison page now read with your words.";
    } catch (e) {
      problem = "Could not save: " + (e instanceof Error ? e.message : "unknown error");
    }
    busy = false;
  }

  async function clear() {
    const counting = tab === "counting";
    if (!confirm(counting ? "Stop using your own Counting? The Unison page goes back to the usual 1 e & a." : "Stop using your own syllables? The Unison page goes back to Kodály.")) return;
    busy = true;
    problem = notice = "";
    try {
      const rest = { ...($mySyllables ?? {}) };
      delete rest[counting ? "counting" : "syllables"];
      await saveMySyllables(rest.syllables || rest.counting ? rest : null);
      if (counting) countDraft = toCountDraft(countingTemplate);
      else draft = withCompoundRow(clone(syllableTemplates[0].syllables));
      notice = "Removed.";
    } catch (e) {
      problem = "Could not remove them: " + (e instanceof Error ? e.message : "unknown error");
    }
    busy = false;
  }

  const input =
    "w-20 border border-sr-hairline bg-sr-raise text-sr-ink rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sr-action";
</script>

<section id="syllables" class="w-full max-w-5xl bg-sr-panel border border-sr-hairline rounded-lg p-6 flex flex-col gap-5 scroll-mt-20">
  <div class="flex flex-col gap-1">
    <h2 class="text-lg font-semibold text-sr-ink">Rhythm syllables</h2>
    <p class="text-sm text-sr-muted">
      Use the words your groups already say. Save your own Syllables, your own Counting, or both: the
      Unison page then reads with your words.
    </p>
  </div>

  {#if !loaded}
    <p class="text-sm text-sr-muted">Loading…</p>
  {:else if !$syllablesAvailable}
    <p class="text-sm text-sr-muted">Sign in to keep your own syllables.</p>
  {:else}
    <div role="tablist" aria-label="Kind of syllables" class="syl-tabs" on:keydown={tabKeys}>
      {#each TABS as [t, label]}
        <button
          type="button"
          role="tab"
          id="syl-tab-{t}"
          aria-selected={tab === t}
          aria-controls="syl-panel"
          tabindex={tab === t ? 0 : -1}
          class="sr-tab px-4 py-1.5 {tab === t ? 'sr-on' : ''}"
          data-state={tab === t ? "active" : "inactive"}
          data-syllable-tab={t}
          on:click={() => pickTab(t)}
        >{label}</button>
      {/each}
    </div>
    <p class="text-sm text-sr-muted -mt-2">
      {#if tab === "kodaly"}
        Your own syllables: Kodály with your words (ta or tu, ti-ti or ti-ka, sh or rest), Takadimi, du-de, or words of your own. Start from a template.
      {:else}
        Every beat says its number (1, 2, 3). Choose the words between the beats, and how held notes and rests read.
      {/if}
    </p>

    <div id="syl-panel" role="tabpanel" aria-labelledby="syl-tab-{tab}" class="flex flex-col gap-5">
    {#if tab === "kodaly"}
    <label class="flex flex-wrap items-center gap-2 text-sm text-sr-ink-2">
      Start from
      <select class="bg-sr-raise border border-sr-hairline rounded-md px-2 py-1 text-sm" on:change={startFrom}>
        <option value="">Choose a template…</option>
        {#each syllableTemplates as t}
          <option value={t.id}>{t.label}</option>
        {/each}
      </select>
    </label>

    {/if}
    <div class="grid gap-6 lg:grid-cols-2">
      <!-- The words -->
      {#if tab === "counting"}
      <div class="flex flex-col gap-5" data-counting-fields>
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-label mb-1">Simple meter (2/4, 3/4, 4/4)</legend>
          <p class="text-xs text-sr-muted">Four sixteenths fill one beat. Type what your groups say on each note; the first is always the beat's number.</p>
          <div class="figure" style="--cols: 4">
            <span class="notes" aria-hidden="true">{@html notesSvg([0, 1, 2, 3], 4, 2)}</span>
            <span class="box given" aria-hidden="true">1</span>
            {#each [0, 1, 2] as i}
              <input class="box" bind:value={countDraft.words[i]} aria-label="Sixteenth {i + 2} of a beat" />
            {/each}
          </div>
          {#if examples.simple.length}
            <ul class="examples" aria-label="How other figures read">
              {#each examples.simple as ex}
                <li><span class="text-sr-muted">{ex.label}:</span> <strong>{ex.words}</strong></li>
              {/each}
            </ul>
          {/if}
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="sr-label mb-1">Compound meter (6/8, 9/8, 12/8)</legend>
          <p class="text-xs text-sr-muted">Six sixteenths fill one dotted-quarter beat, and each has its own box, so the sixteenth after a dotted eighth (the fourth) can have its own word. Eighths fall on the first, third and fifth.</p>
          <div class="figure" style="--cols: 6">
            <span class="notes" aria-hidden="true">{@html notesSvg([0, 1, 2, 3, 4, 5], 6, 2)}</span>
            <span class="box given" aria-hidden="true">1</span>
            {#each [0, 1, 2, 3, 4] as i}
              <input class="box" bind:value={countDraft.compound[i]} placeholder={COUNT_COMPOUND[i]} aria-label="Sixteenth {i + 2} of a dotted-quarter beat" />
            {/each}
            <span class="notes" aria-hidden="true">{@html notesSvg([0, 2, 4], 6, 1)}</span>
            {#each compoundEighths as w, i}
              <span class="box derived" style="grid-column: {i * 2 + 1}" aria-hidden="true">{w}</span>
            {/each}
          </div>
          <p class="text-xs text-sr-muted">Three eighths read {compoundEighths.join(" ")} (shown, not typed: they come from the boxes above). Leave all five empty for Counting's 1 la li.</p>
          {#if examples.compound.length}
            <ul class="examples" aria-label="How other compound figures read">
              {#each examples.compound as ex}
                <li><span class="text-sr-muted">{ex.label}:</span> <strong>{ex.words}</strong></li>
              {/each}
            </ul>
          {/if}
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Held notes</legend>
          <label class="flex items-center gap-2 text-sm text-sr-ink-2">
            <input type="radio" bind:group={countDraft.held} value="count" /> Count the held beats: 1_(2)
          </label>
          <label class="flex flex-wrap items-center gap-2 text-sm text-sr-ink-2">
            <input type="radio" bind:group={countDraft.held} value="word" /> The number, then
            <input class={input} bind:value={countDraft.holdWord} on:focus={() => (countDraft.held = "word")} aria-label="Each further beat of a held note" />
            for each beat it is held
          </label>
          <label class="flex items-center gap-2 text-sm text-sr-ink-2">
            <input type="radio" bind:group={countDraft.held} value="none" /> Just the number
          </label>
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Rests</legend>
          <label class="flex items-center gap-2 text-sm text-sr-ink-2">
            <input type="radio" bind:group={countDraft.rest} value="count" /> Counted silently: (1)
          </label>
          <label class="flex flex-wrap items-center gap-2 text-sm text-sr-ink-2">
            <input type="radio" bind:group={countDraft.rest} value="word" /> A word:
            <input class={input} bind:value={countDraft.restWord} on:focus={() => (countDraft.rest = "word")} aria-label="Rest" />
          </label>
        </fieldset>
      </div>
      {:else}
      <div class="flex flex-col gap-4">
        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">The beat</legend>
          <label class="flex items-center gap-2 text-sm text-sr-ink-2">
            <input class={input} bind:value={draft.beat} aria-label="Quarter note" /> a quarter note
          </label>
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Dividing the beat</legend>
          <div class="flex flex-wrap items-center gap-1">
            {#each [0, 1, 2, 3] as i}
              <input class={input} bind:value={draft.slots[i]} aria-label="Sixteenth {i + 1} of a beat" />
            {/each}
          </div>
          <p class="text-xs text-sr-muted">The four sixteenths of a beat (wa-ter-mel-on, say).</p>
          <div class="flex flex-wrap items-center gap-1 mt-2 text-sm text-sr-ink-2">
            <input class={input} bind:value={draft.eighths[0]} placeholder={draft.slots[0]} aria-label="Eighth on the beat" />
            <input class={input} bind:value={draft.eighths[1]} placeholder={draft.slots[2]} aria-label="Eighth off the beat" />
            two eighths
          </div>
          <p class="text-xs text-sr-muted">
            Words of their own for eighths (ap-ple, say). Leave both empty and eighths take the first and third
            sixteenth ({draft.slots[0]}-{draft.slots[2]}).
          </p>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="sr-label mb-1">Eighths and sixteenths mixed</legend>
          {#each MIXED_ROWS as [figure, label]}
            <div class="flex flex-wrap items-center gap-2">
              <span class="rhythm-icon !w-12 !h-8 shrink-0 text-sr-ink" aria-hidden="true">{@html svgFor(figure)}</span>
              <span class="text-xs text-sr-muted w-32">{label}</span>
              {#each Array(MIXED_FIGURES[figure]) as _, i}
                <input
                  class="{input} !w-16"
                  bind:value={draft.named[figure][i]}
                  placeholder={worked[figure]?.[i] ?? ""}
                  aria-label="{label}, note {i + 1}"
                />
              {/each}
            </div>
          {/each}
          <p class="text-xs text-sr-muted">
            Leave a figure empty and each note takes its eighth or sixteenth word, as shown faintly.
          </p>
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Compound meter (6/8, 9/8, 12/8)</legend>
          <div class="flex flex-wrap items-center gap-1">
            {#each [0, 1, 2, 3, 4, 5] as i}
              <input
                class={input}
                bind:value={draft.compoundSlots[i]}
                placeholder={COUNTING_COMPOUND[i]}
                aria-label="Sixteenth {i + 1} of a dotted-quarter beat"
              />
            {/each}
          </div>
          <p class="text-xs text-sr-muted">
            The six sixteenths of a dotted-quarter beat; eighths take the first, third and fifth. Leave all six empty
            to read compound meter in Counting (1 la li).
          </p>
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Held notes</legend>
          <div class="flex flex-wrap items-center gap-1 text-sm text-sr-ink-2">
            <input class={input} bind:value={draft.holdStart} aria-label="Start of a held note" />
            then
            <input class={input} bind:value={draft.holdEach} aria-label="Each further beat of a held note" placeholder="(nothing)" />
            for each beat it is held
          </div>
          <p class="text-xs text-sr-muted">Leave the second empty if your groups do not voice the held beats.</p>
        </fieldset>

        <fieldset class="flex flex-col gap-1">
          <legend class="sr-label mb-1">Rests</legend>
          <label class="flex items-center gap-2 text-sm text-sr-ink-2">
            <input class={input} bind:value={draft.rest} aria-label="Rest" /> any rest
          </label>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="sr-label mb-1">Figures with their own names</legend>
          {#each NAMED_ROWS as [figure, label]}
            <div class="flex flex-wrap items-center gap-2">
              <span class="rhythm-icon !w-12 !h-8 shrink-0 text-sr-ink" aria-hidden="true">{@html svgFor(figure)}</span>
              <span class="text-xs text-sr-muted w-32">{label}</span>
              {#each Array(NAMED_FIGURES[figure]) as _, i}
                <input class="{input} !w-16" bind:value={draft.named[figure][i]} aria-label="{label}, note {i + 1}" />
              {/each}
            </div>
          {/each}
        </fieldset>
      </div>
      {/if}

      <!-- What the exercises will print -->
      <div class="flex flex-col gap-2">
        <h3 class="sr-label">How it reads</h3>
        {#if !checked.ok}
          <p class="text-sm text-sr-danger" role="alert">{checked.error}</p>
        {:else}
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {#each preview as row (row.name)}
              <li class="flex items-center gap-2 bg-sr-raise border border-sr-hairline rounded px-2 py-1">
                <span class="rhythm-icon !w-12 !h-8 shrink-0 text-sr-ink" title={row.label}>{@html svgFor(row.name)}</span>
                <span class="text-sm text-sr-ink font-medium">{row.syllables.join(" ")}</span>
              </li>
            {/each}
          </ul>
          <p class="text-xs text-sr-muted">From the downbeat of a 4/4 bar. Held notes spell the beats they run through.</p>
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-2">
            {#each compoundPreview as row (row.name)}
              <li class="flex items-center gap-2 bg-sr-raise border border-sr-hairline rounded px-2 py-1">
                <span class="rhythm-icon !w-12 !h-8 shrink-0 text-sr-ink" title={row.label}>{@html svgFor(row.name)}</span>
                <span class="text-sm text-sr-ink font-medium">{row.syllables.join(" ")}</span>
              </li>
            {/each}
          </ul>
          <p class="text-xs text-sr-muted">Compound figures from the downbeat of a 6/8 bar.</p>
        {/if}
      </div>
    </div>

    </div>

    {#if problem}<p class="text-sm text-sr-danger" role="alert">{problem}</p>{/if}
    {#if notice}<p class="text-sm text-sr-ink-2" role="status">{notice}</p>{/if}

    <div class="flex flex-wrap gap-2 items-center">
      <button class="sr-btn" on:click={save} disabled={busy || !checked.ok || (hasSaved && !dirty)}>
        {hasSaved ? "Save changes" : tab === "counting" ? "Save as my Counting" : "Save as my syllables"}
      </button>
      {#if hasSaved}
        <button class="sr-btn-quiet text-sr-danger" on:click={clear} disabled={busy}>Stop using my own</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  /* A figure with a box under each note: the notes and boxes share one grid. */
  .figure {
    display: grid;
    grid-template-columns: repeat(var(--cols), 56px);
    row-gap: 4px;
    color: var(--sr-ink);
    max-width: 100%;
    overflow-x: auto;
  }
  .figure .notes { grid-column: 1 / -1; line-height: 0; }
  .figure .box {
    width: 48px;
    margin: 0 4px;
    box-sizing: border-box;
    border: 1px solid var(--sr-hairline);
    background: var(--sr-raise);
    color: var(--sr-ink);
    border-radius: 6px;
    padding: 4px 2px;
    font-size: 14px;
    text-align: center;
  }
  .figure .box:focus { outline: 2px solid var(--sr-action); outline-offset: 0; }
  .figure .given, .figure .derived { color: var(--sr-muted); background: transparent; }
  .figure .derived { border-style: dashed; }
  .examples { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--sr-ink); }

  /* The account page's own tab bar (account.astro .account-tabs): a segmented pill. */
  .syl-tabs {
    display: inline-flex;
    align-self: flex-start;
    gap: 2px;
    padding: 5px;
    background: var(--sr-track);
    border-radius: 999px;
  }
</style>
