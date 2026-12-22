<script lang="ts">
  /**
   * The games' setup: two tabs, Levels and Customize (Blaine, 18 November
   * 2026: "the custom option is hidden at the bottom and really hard to
   * find"). Levels are big buttons, one a level, never a menu; Customize
   * holds the game's own choices (the `custom` slot). Choosing Customize
   * plays the custom setup; choosing a level plays that level. What is shared
   * by both (names, tempo...) goes in the default slot, under the panel.
   *
   * `selected` is the level's index, or -1 for Customize. Tabs per the web
   * guidance: buttons in a labelled tablist, aria-selected, arrows move
   * between the two, a tabpanel each; the selected tab has an underline, not
   * colour alone.
   */
  import { createEventDispatcher } from "svelte";
  import { SlidersHorizontal, ListOrdered } from "lucide-svelte";

  /**
   * The levels: a name, and a few words of what is in it. `icons` (raw SVGs,
   * the rhythm figures' own) and `meters` ("2/4") show instead of the name,
   * which is still the button's accessible name (Tap the rhythm, 18 November).
   */
  export let levels: { name: string; detail?: string; icons?: string[]; meters?: string[] }[];
  /** The level chosen (0-based), or -1 for Customize. */
  export let selected: number;
  /** A name for the tabs and the data attribute the checks find it by. */
  export let game: string;
  /** Nothing can be changed (a round is playing). */
  export let disabled = false;

  const dispatch = createEventDispatcher<{ select: number }>();
  /** The level to go back to from Customize. */
  let lastLevel = Math.max(0, selected);
  $: if (selected >= 0) lastLevel = selected;
  $: custom = selected < 0;
  $: hasSymbols = levels.some((l) => l.icons?.length || l.meters?.length);

  const id = `gl-${game}`;
  let tabs: HTMLButtonElement[] = [];
  function pick(toCustom: boolean) {
    if (disabled || toCustom === custom) return;
    dispatch("select", toCustom ? -1 : lastLevel);
  }
  function arrows(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const toCustom = e.key === "End" || (e.key !== "Home" && !custom);
    pick(toCustom);
    tabs[toCustom ? 1 : 0]?.focus();
  }
</script>

<div class="gl" data-game-levels={game}>
  <div class="gl-head">
    <div class="switch" role="tablist" aria-label="Levels or your own setup" tabindex="-1" on:keydown={arrows}>
      <button bind:this={tabs[0]} type="button" role="tab" id="{id}-levels" aria-selected={!custom} tabindex={custom ? -1 : 0} {disabled} on:click={() => pick(false)} data-tab="levels">
        <ListOrdered size={17} aria-hidden="true" /> Levels
      </button>
      <button bind:this={tabs[1]} type="button" role="tab" id="{id}-custom" aria-selected={custom} tabindex={custom ? 0 : -1} {disabled} on:click={() => pick(true)} data-tab="customize">
        <SlidersHorizontal size={17} aria-hidden="true" /> Customize
      </button>
    </div>
  </div>

  <div class="panel-wrap">
    <div role="tabpanel" aria-labelledby="{id}-levels" hidden={custom}>
      <div class="levels" class:symbols={hasSymbols}>
        {#each levels as l, i}
          <button type="button" class="lvl" class:on={selected === i} aria-pressed={selected === i} {disabled} on:click={() => dispatch("select", i)} data-level={i}>
            <span class="n">{i + 1}</span>
            {#if l.icons?.length || l.meters?.length}
              <span class="txt">
                <span class="sym" aria-hidden="true">
                  {#each l.meters ?? [] as m}<span class="tsig"><span>{m.split("/")[0]}</span><span>{m.split("/")[1]}</span></span>{/each}
                  {#each l.icons ?? [] as svg}<span class="rhythm-icon fig">{@html svg}</span>{/each}
                </span>
                <span class="sr-only">{l.name}</span>
                {#if l.detail}<small>{l.detail}</small>{/if}
              </span>
            {:else}
              <span class="txt"><b>{l.name}</b>{#if l.detail}<small>{l.detail}</small>{/if}</span>
            {/if}
          </button>
        {/each}
      </div>
    </div>
    <div role="tabpanel" aria-labelledby="{id}-custom" hidden={!custom}>
      {#if custom}<div class="custom"><slot name="custom" /></div>{/if}
    </div>
  </div>
  <slot />
</div>

<style>
  .gl {
    display: flex;
    flex-direction: column;
    gap: 1.05rem;
    width: 100%;
    padding: 1.2rem 1.3rem 1.3rem;
    border-radius: var(--sr-r-lg);
    background: var(--sr-panel);
    border: 1px solid var(--sr-hairline-2);
    box-shadow: var(--sr-card-shadow);
  }
  .gl-head {
    display: flex;
    justify-content: center;
  }
  .switch {
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 999px;
    background: var(--sr-track);
    border: 1px solid var(--sr-hairline-2);
  }
  .switch button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    min-height: 2.5rem;
    min-width: 9.25rem;
    padding: 0.4rem 1.25rem;
    border-radius: 999px;
    border: 1.5px solid transparent;
    background: transparent;
    font-family: var(--sr-font-display);
    font-size: 0.98rem;
    font-weight: 600;
    color: var(--sr-muted);
    transition: background 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  }
  .switch button:hover:not(:disabled):not([aria-selected="true"]) {
    color: var(--sr-ink);
  }
  .switch button[aria-selected="true"] {
    background: var(--sr-panel);
    color: var(--sr-action-fg);
    border-color: color-mix(in srgb, var(--sr-action) 38%, var(--sr-hairline));
    box-shadow: var(--sr-thumb-shadow);
  }
  .switch button[aria-selected="true"] :global(svg) {
    color: var(--sr-action);
  }
  .switch button:focus-visible {
    outline: 2px solid var(--sr-action-fg);
    outline-offset: 2px;
  }
  .switch button:disabled {
    opacity: 0.55;
  }
  .levels {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12.75rem, 1fr));
    gap: 0.6rem;
  }
  .levels.symbols {
    grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  }
  .lvl {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    min-height: 3.75rem;
    padding: 0.65rem 0.85rem;
    border-radius: var(--sr-r-md);
    background: var(--sr-track);
    border: 2px solid transparent;
    text-align: left;
    color: var(--sr-ink);
    transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
  }
  .lvl:hover:not(:disabled):not(.on) {
    background: color-mix(in srgb, var(--sr-tint) 55%, var(--sr-track));
    border-color: color-mix(in srgb, var(--sr-action) 30%, transparent);
  }
  .lvl:focus-visible {
    outline: 2px solid var(--sr-action-fg);
    outline-offset: 2px;
  }
  .lvl.on {
    background: var(--sr-sky);
    border-color: var(--sr-action);
    color: var(--sr-sky-ink);
    box-shadow: 0 4px 14px -8px color-mix(in srgb, var(--sr-action) 55%, transparent);
  }
  .lvl:disabled {
    opacity: 0.55;
  }
  .n {
    flex: none;
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 999px;
    background: var(--sr-panel);
    color: var(--sr-muted);
    font-family: var(--sr-font-display);
    font-weight: 600;
    font-size: 0.92rem;
    box-shadow: var(--sr-thumb-shadow);
    transition: background 120ms ease, color 120ms ease;
  }
  .lvl.on .n {
    background: var(--sr-action);
    color: var(--sr-action-ink);
    box-shadow: none;
  }
  .txt {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    line-height: 1.22;
    min-width: 0;
  }
  .txt b {
    font-family: var(--sr-font-display);
    font-weight: 600;
    font-size: 0.96rem;
    color: var(--sr-ink);
  }
  .lvl.on .txt b {
    color: var(--sr-sky-ink);
  }
  .txt small {
    font-size: 0.77rem;
    font-weight: 600;
    color: var(--sr-muted);
  }
  .lvl.on .txt small {
    color: var(--sr-sky-ink);
    opacity: 0.85;
  }
  .sym {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.4rem;
    min-height: 1.9rem;
  }
  /* The figures at their own size (scripts/render-rhythm-icons.mjs draws every notehead alike). */
  .fig {
    width: auto;
    height: auto;
    flex: none;
  }
  .fig :global(svg) {
    max-height: 1.75rem;
  }
  .tsig {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    font-family: var(--sr-font-display);
    font-weight: 600;
    font-size: 0.9rem;
    line-height: 0.88;
  }
  .custom {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  @media (max-width: 30rem) {
    .gl {
      padding: 0.95rem 0.9rem 1rem;
      gap: 0.85rem;
    }
    .switch {
      display: grid;
      width: 100%;
    }
    .switch button {
      min-width: 0;
      min-height: 2.75rem;
      padding: 0.45rem 0.75rem;
    }
    .levels.symbols {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.45rem;
    }
    .levels.symbols .lvl {
      padding: 0.5rem 0.55rem;
      gap: 0.45rem;
    }
    .levels.symbols .n {
      width: 1.65rem;
      height: 1.65rem;
      font-size: 0.82rem;
    }
    .levels.symbols .fig :global(svg) {
      max-height: 1.45rem;
    }
  }
  @media (pointer: coarse) {
    .switch button {
      min-height: 44px;
    }
  }
  @media (forced-colors: active) {
    .switch button[aria-selected="true"] {
      border-color: Highlight;
    }
  }
</style>
