<script lang="ts">
  /** "Your best: 14 bars" on a game's card, from this browser (game-best.ts); nothing until there is one. */
  import { onMount } from "svelte";
  import { readBest } from "../../lib/games/game-best";
  export let game: string;
  let label = "";
  onMount(() => (label = readBest(game)?.label ?? ""));
</script>

{#if label}<span data-game-best={game}>Your best: <b>{label}</b></span>{/if}
