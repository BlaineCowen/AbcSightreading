<script lang="ts">
  /**
   * The count-in's word, big (count-in.ts): 1, 2, Ready, Go. A row of its own
   * above the music, never over it: the count-in is when the music is read.
   * The row keeps its height with or without a word (`idle` shows instead),
   * so nothing below it moves.
   */
  export let word: string | null = null;
  /** What the row says when no count-in is on. */
  export let idle = "";
</script>

<div class="count-in" aria-live="polite" data-count-in={word ?? ""}>
  {#if word}
    {#key word}<span class="word" class:go={word === "Go"}>{word}</span>{/key}
  {:else}
    <span class="idle">{idle}</span>
  {/if}
</div>

<style>
  .count-in {
    height: 3.5rem;
    display: grid;
    place-items: center;
  }
  .word {
    font-family: var(--sr-font-display);
    font-weight: 800;
    font-size: 2.4rem;
    line-height: 1;
    padding: 0.3rem 1.4rem;
    border-radius: 999px;
    background: var(--sr-tint);
    color: var(--sr-action-fg);
    animation: pop 200ms ease-out;
  }
  .word.go {
    background: var(--sr-action);
    color: var(--sr-action-ink);
  }
  .idle {
    font-size: 0.9rem;
    color: var(--sr-muted);
    text-align: center;
  }
  @keyframes pop {
    from { transform: scale(0.7); opacity: 0; }
    to { transform: scale(1); opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .word { animation: none; }
  }
</style>
