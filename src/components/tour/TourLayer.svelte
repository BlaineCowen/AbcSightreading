<script lang="ts">
  /**
   * The first visit and the walkthrough (src/lib/tour.ts), on the three
   * practice pages. A welcome card the first time, in the corner beside the
   * exercise the page opened with (it never covers or blocks the music), then,
   * when asked for, a bubble at a time pointing at one control, the rest of
   * the page dimmed. Started again by `sr-start-tour`
   * (the "?" button, the navbar) or `?tour=1`.
   */
  import { onDestroy, onMount, tick } from "svelte";
  import { fade, fly } from "svelte/transition";
  import { trackStep } from "../../lib/track";
  import { revealScore } from "../../lib/reveal-score";
  import X from "lucide-svelte/icons/x";
  import {
    FIRST_STEP_HREF,
    TOUR_STEPS,
    arrival,
    browserStore,
    markTourSeen,
    markWelcomed,
    shouldWelcome,
    tourPageFor,
    whenOpened,
    type TourPage,
    type TourStep,
  } from "../../lib/tour";

  /** A student's start is the teacher's assignment, never this card. */
  export let student = false;

  let page: TourPage | null = null;
  let welcoming = false;
  let steps: TourStep[] = [];
  let index = -1;
  let rect: DOMRect | null = null;
  let bubble: HTMLElement;
  let bubbleH = 0;
  let vw = 0;
  let vh = 0;
  let returnFocus: HTMLElement | null = null;
  let reduceMotion = false;
  let frame = 0;

  const storage = browserStore;
  /** The page opened with an exercise on it, so the card talks about that. */
  let ready = false;

  $: running = index >= 0 && index < steps.length;
  $: step = running ? steps[index] : null;
  $: if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("sr-tour-open", running);
    document.documentElement.classList.toggle("sr-welcome-open", welcoming);
  }

  /** On screen and drawn: not missing, not display:none, not inside a closed menu. */
  function anchorOf(s: TourStep): HTMLElement | null {
    const el = document.querySelector<HTMLElement>(`[data-tour="${s.anchor}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    if (el.closest("[inert]")) return null;
    return el;
  }

  async function start(waitForPage = false) {
    if (!page) return;
    welcoming = false;
    returnFocus = document.activeElement as HTMLElement | null;
    // Close whatever is open first (a settings popover, the preset menu).
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await tick();
    // A page still drawing (opened with ?tour=1) may not have every control
    // yet: wait a moment for them, then leave out any that never came.
    const all = TOUR_STEPS[page];
    const until = Date.now() + 2500;
    while (waitForPage && Date.now() < until && all.some((s) => !anchorOf(s))) {
      await new Promise((r) => setTimeout(r, 150));
    }
    steps = all.filter((s) => anchorOf(s));
    if (!steps.length) return;
    await show(0);
  }

  async function show(i: number) {
    index = i;
    const el = steps[i] && anchorOf(steps[i]);
    if (!el) {
      rect = null;
      return;
    }
    // Fixed controls (the playback bar, Tools) are already in view.
    if (getComputedStyle(el).position !== "fixed" && !el.closest(".playback-bar")) {
      el.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    }
    measure();
    // Smooth scrolling ends when it ends: measure again once it has settled.
    for (const ms of [250, 600, 1000]) setTimeout(() => index === i && measure(), ms);
    await tick();
    bubble?.querySelector<HTMLElement>("[data-tour-next]")?.focus({ preventScroll: true });
  }

  /** Follows the control while the page scrolls into place, and on resize. */
  function measure() {
    cancelAnimationFrame(frame);
    // steps[index], not `step`: that updates only at the next tick.
    const current = index >= 0 ? steps[index] : null;
    const el = current && anchorOf(current);
    rect = el ? el.getBoundingClientRect() : null;
    vw = window.innerWidth;
    vh = window.innerHeight;
  }
  function follow() {
    if (index < 0) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  }

  function finish() {
    index = -1;
    steps = [];
    rect = null;
    if (page) markTourSeen(page, storage());
    markWelcomed(storage());
    returnFocus?.focus?.({ preventScroll: true });
  }

  const next = () => (index + 1 < steps.length ? show(index + 1) : finish());
  const back = () => index > 0 && show(index - 1);

  /** What they chose on the card, once. */
  const chose = (choice: "read" | "step1" | "tour" | "used" | "close") => trackStep("welcome", { page: page ?? "", choice });

  /** Read the exercise that is there: the card goes, and the score comes into view if it is not. */
  function readIt() {
    chose("read");
    skipWelcome();
    revealScore(document.getElementById("paper"));
  }

  function showAround() {
    chose("tour");
    void start();
  }

  function closeCard() {
    chose("close");
    skipWelcome();
  }

  /** They went straight to Play or New exercise: the card has done its job, and it must not sit on the music. */
  function onUse(e: MouseEvent) {
    if (!welcoming || !(e.target as Element | null)?.closest?.('.playback-bar, [data-tour="new"]')) return;
    chose("used");
    skipWelcome();
  }

  function quickStart() {
    chose("step1");
    markWelcomed(storage());
    welcoming = false;
    window.location.href = FIRST_STEP_HREF;
  }

  function skipWelcome() {
    markWelcomed(storage());
    if (page) markTourSeen(page, storage());
    welcoming = false;
  }

  /** Something that must be seen opened over the page (tourStepAside): no card over it, now or later. */
  let steppedAside = false;
  function stepAside() {
    steppedAside = true;
    if (welcoming) {
      markWelcomed(storage());
      welcoming = false;
    }
    if (index >= 0) finish();
  }

  function onKey(e: KeyboardEvent) {
    if (welcoming && e.key === "Escape") {
      // A settings box open over the page takes this Esc; the card is not in its way.
      if (document.documentElement.classList.contains("sr-pop-open")) return;
      closeCard();
      return;
    }
    if (!running) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finish();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      back();
    }
  }

  const onStart = () => void start();

  onMount(() => {
    page = tourPageFor(location.pathname);
    reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    vw = window.innerWidth;
    vh = window.innerHeight;
    window.addEventListener("sr-start-tour", onStart);
    window.addEventListener("sr-tour-step-aside", stepAside);
    window.addEventListener("scroll", follow, { passive: true, capture: true });
    window.addEventListener("resize", follow);
    window.addEventListener("scrollend", follow, { capture: true });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("click", onUse, true);
    if (!page) return;
    // The page draws its controls after this mounts; wait for them.
    const { search, hash } = arrival();
    const asked = new URLSearchParams(search).get("tour") === "1";
    if (asked) setTimeout(() => void start(true), 600);
    else if (shouldWelcome({ page, search, hash, student, store: storage() })) {
      void whenOpened(8000).then(async (withExercise) => {
        ready = withExercise || page === "piano";
        await new Promise((r) => setTimeout(r, 700));
        welcoming = !steppedAside && !running;
      });
    }
  });
  onDestroy(() => {
    if (typeof window === "undefined") return;
    window.removeEventListener("sr-start-tour", onStart);
    window.removeEventListener("sr-tour-step-aside", stepAside);
    window.removeEventListener("scroll", follow, { capture: true } as EventListenerOptions);
    window.removeEventListener("resize", follow);
    window.removeEventListener("scrollend", follow, { capture: true } as EventListenerOptions);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("click", onUse, true);
    document.documentElement.classList.remove("sr-tour-open", "sr-welcome-open");
    cancelAnimationFrame(frame);
  });

  const PAD = 8;
  const GAP = 14;
  $: phone = vw > 0 && vw <= 640;
  $: hole = rect && {
    left: rect.left - PAD,
    top: rect.top - PAD,
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  };
  /** Under the control when it fits, else over it; on a phone a sheet at the edge away from it. */
  $: place = (() => {
    if (!hole) return phone ? "bottom: 16px" : `top: ${Math.max(16, vh / 2 - bubbleH / 2)}px; left: ${Math.max(16, vw / 2 - 176)}px`;
    if (phone) return hole.top + hole.height / 2 > vh / 2 ? "top: 76px" : "bottom: 16px";
    const width = Math.min(352, vw - 32);
    const left = Math.min(Math.max(16, hole.left + hole.width / 2 - width / 2), vw - width - 16);
    const below = hole.top + hole.height + GAP;
    const top = below + bubbleH + 16 <= vh ? below : Math.max(16, hole.top - GAP - bubbleH);
    return `top: ${top}px; left: ${left}px; width: ${width}px`;
  })();
</script>

{#if welcoming}
  <!-- Beside the page, not over it: no focus taken, everything under it still works. Esc is onKey's. -->
  <section class="tour-welcome sr-panel no-print" aria-labelledby="tour-welcome-title" transition:fly={{ y: reduceMotion ? 0 : 12, duration: reduceMotion ? 0 : 200 }}>
    <button class="tour-close" aria-label="Close" on:click={closeCard}><X size={18} /></button>
    {#if ready}
      <h2 id="tour-welcome-title" class="tour-h">Your first exercise is ready</h2>
      <p class="tour-p">
        {#if page === "choral"}
          Press Play to hear every part. Choose your voicing under Voices, and a UIL level under Preset.
        {:else if page === "piano"}
          Press Play to hear it. Choose your level in the pills above, and New exercise writes another.
        {:else}
          Press Play to hear it. Change the key, notes or rhythms in the pills above, and New exercise writes another.
        {/if}
      </p>
    {:else}
      <h2 id="tour-welcome-title" class="tour-h">New here?</h2>
      <p class="tour-p">New exercise writes one from the settings on the page. Change any of them first, or just press it.</p>
    {/if}
    <div class="tour-actions">
      {#if ready}<button class="sr-btn" on:click={readIt}>Read it</button>{/if}
      <button class={ready ? "sr-tok" : "sr-btn"} on:click={showAround}>Show me around</button>
    </div>
    {#if page === "unison"}
      <p class="tour-hint">New to reading music? <button class="tour-link" on:click={quickStart}>Start at step 1</button>, a short rhythm to clap.</p>
    {/if}
  </section>
{/if}

{#if running && step}
  <!-- Catches clicks on the dimmed page, so nothing behind changes mid-tour. -->
  <div class="tour-catch" aria-hidden="true"></div>
  {#if hole}
    <div class="tour-hole" style="left: {hole.left}px; top: {hole.top}px; width: {hole.width}px; height: {hole.height}px"></div>
  {:else}
    <div class="tour-scrim"></div>
  {/if}
  <div
    bind:this={bubble}
    bind:clientHeight={bubbleH}
    class="tour-bubble sr-panel"
    class:tour-sheet={phone}
    style={place}
    role="dialog"
    aria-modal="true"
    aria-labelledby="tour-title"
    aria-describedby="tour-body"
  >
    {#key index}
      <div in:fade={{ duration: reduceMotion ? 0 : 140 }}>
        <p class="tour-count">{index + 1} of {steps.length}</p>
        <h2 id="tour-title" class="tour-h">{step.title}</h2>
        <p id="tour-body" class="tour-p">{step.body}</p>
      </div>
    {/key}
    <div class="tour-nav">
      <button class="sr-btn-quiet tour-skip" on:click={finish}>Skip tour</button>
      <span class="tour-dots" aria-hidden="true">
        {#each steps as _, i}<span class:on={i === index}></span>{/each}
      </span>
      <span class="flex gap-2">
        {#if index > 0}<button class="sr-tok" on:click={back}>Back</button>{/if}
        <button class="sr-btn" data-tour-next on:click={next}>{index + 1 < steps.length ? "Next" : "Done"}</button>
      </span>
    </div>
  </div>
{/if}

<style>
  .tour-scrim,
  .tour-catch {
    position: fixed;
    inset: 0;
    z-index: 80;
  }
  .tour-scrim {
    background: rgb(var(--sr-bar-rgb) / 0.62);
  }
  .tour-hole {
    position: fixed;
    z-index: 81;
    border-radius: var(--sr-r-md);
    box-shadow:
      0 0 0 3px var(--sr-action),
      0 0 0 9999px rgb(var(--sr-bar-rgb) / 0.62);
    pointer-events: none;
    transition: left 0.22s ease, top 0.22s ease, width 0.22s ease, height 0.22s ease;
  }
  .tour-bubble,
  .tour-welcome {
    position: fixed;
    z-index: 82;
    padding: 1.1rem 1.25rem 1rem;
    border: 1px solid var(--sr-hairline);
    box-shadow: 0 18px 50px -20px rgb(var(--sr-bar-rgb) / 0.6);
    color: var(--sr-ink);
  }
  .tour-bubble {
    width: min(22rem, calc(100vw - 2rem));
    transition: top 0.22s ease, left 0.22s ease;
  }
  .tour-sheet {
    left: 16px !important;
    right: 16px;
    width: auto !important;
  }
  /* Bottom corner, clear of the playback bar, where Tools and Feedback sit (they step aside: globals.css). */
  .tour-welcome {
    z-index: 45;
    right: 1rem;
    bottom: calc(var(--sr-bar-h, 4rem) + 1rem + env(safe-area-inset-bottom, 0px));
    width: min(22rem, calc(100vw - 2rem));
  }
  .tour-close {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    width: 2.25rem;
    height: 2.25rem;
    display: grid;
    place-items: center;
    border-radius: 999px;
    color: var(--sr-muted);
  }
  .tour-close:hover { background: var(--sr-track); }
  .tour-h {
    font-family: var(--sr-font-display);
    font-weight: 600;
    font-size: 1.2rem;
    line-height: 1.25;
    margin: 0 2rem 0.35rem 0;
  }
  .tour-p {
    font-size: 0.95rem;
    line-height: 1.5;
    color: var(--sr-muted);
  }
  .tour-count {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--sr-action-fg);
    margin-bottom: 0.15rem;
  }
  .tour-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    margin-top: 1.1rem;
  }
  .tour-hint {
    margin-top: 0.9rem;
    font-size: 0.8rem;
    color: var(--sr-faint);
  }
  .tour-link {
    font-weight: 800;
    color: var(--sr-action-fg);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .tour-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-top: 0.9rem;
  }
  .tour-skip {
    white-space: nowrap;
    font-size: 0.85rem;
    min-height: 2.5rem;
  }
  .tour-dots {
    display: flex;
    gap: 5px;
  }
  .tour-dots span {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--sr-hairline);
  }
  .tour-dots span.on { background: var(--sr-action); }
  @media (max-width: 380px) {
    .tour-dots { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .tour-hole, .tour-bubble { transition: none; }
  }
</style>
