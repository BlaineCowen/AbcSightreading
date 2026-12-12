<script lang="ts">
  /**
   * A game's card on /games shows the game (12 December 2026): a few bars of
   * what it plays, drawn by abcjs, the first `lit` notes blue as if just
   * played right. The card keeps a fixed-height box for it (index.astro), so
   * drawing it after load moves nothing.
   */
  import { onMount } from "svelte";
  import abcjs from "abcjs";

  export let abc: string;
  /** How many notes, from the left, show as played. */
  export let lit = 0;
  let box: HTMLDivElement;

  onMount(() => {
    abcjs.renderAbc(box, abc, { add_classes: true, staffwidth: 360, paddingtop: 2, paddingbottom: 2, paddingleft: 2, paddingright: 2 });
    // Scales to the box (abcjs draws at a fixed size): a viewBox of the drawing's own size, trimmed to what is drawn.
    const svg = box.querySelector("svg");
    // abcjs sets the box's height to the drawing's; the box keeps the card's.
    box.removeAttribute("style");
    if (svg) {
      // The union of what abcjs drew (its own box keeps room below a one-line staff that is empty).
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const el of svg.querySelectorAll<SVGGraphicsElement>(".abcjs-staff, .abcjs-note, .abcjs-rest, .abcjs-bar, .abcjs-clef, .abcjs-time-signature, .abcjs-key-signature, .abcjs-lyric, .abcjs-beam-elem, .abcjs-annotation")) {
        const b = el.getBBox();
        if (!b.width && !b.height) continue;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
      }
      const g = Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : svg.getBBox();
      svg.setAttribute("viewBox", `${g.x - 6} ${g.y - 6} ${g.width + 12} ${g.height + 12}`);
      svg.removeAttribute("width");
      svg.removeAttribute("height");
    }
    [...box.querySelectorAll(".abcjs-note")].slice(0, lit).forEach((n) => n.querySelectorAll("path").forEach((p) => p.setAttribute("fill", "#2f6fe0")));
  });
</script>

<div class="preview" bind:this={box} aria-hidden="true"></div>

<style>
  /* The drawing as big as the box allows, centred; the notes dark on the white paper whatever the card's tint. */
  .preview {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    color: var(--sr-bar);
  }
  .preview :global(svg) {
    width: 100%;
    height: 100%;
  }
</style>
