<script lang="ts">
  /** Pip in tune, the bell (bell.ts; pitch-guide.ts, challenge/scene.ts): the one that points to /challenge. */
  import { bellSvg } from "../lib/bell";
  let className = "";
  export { className as class };
</script>

<svg class="pip {className}" viewBox="-56 -56 112 112" aria-hidden="true">{@html bellSvg("in", 0, true)}</svg>

<style>
  .pip {
    animation: pip-bob 2.4s ease-in-out infinite;
  }
  @keyframes pip-bob {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    45% { transform: translateY(-10%) scale(0.97, 1.03); }
    55% { transform: translateY(-10%) scale(0.97, 1.03); }
    90% { transform: translateY(0) scale(1.05, 0.95); }
  }
  @media (prefers-reduced-motion: reduce) {
    .pip { animation: none; }
  }
</style>
