<script context="module" lang="ts">
  let celSeq = 0;

  export type CelebrationBadge = {
    badgeId: string;
    level: number;
    name: string;
    says: string;
    icon: string;
    colour: string;
  };
</script>

<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { get } from "svelte/store";
  import { badgeMeta } from "../lib/badges";
  import { modal } from "../lib/modal";
  import { tuner } from "../lib/tuner/store";
  import { droneOn } from "../lib/tools/state";
  import BadgeMedal from "./BadgeMedal.svelte";

  /**
   * Spotlight Flip celebration modal when a student unlocks one or more badges:
   * a single clean 180-degree flip from the engraved navy/gold treble-clef back
   * to the Recital Medallion front, framed by softly masked rays strictly
   * clipped inside the rounded card. Queues multiple badges cleanly and stays
   * silent if the tuner, metronome, drone, or reduced-motion is active.
   */
  export let badges: CelebrationBadge[] = [];
  export let ctaLabel = "Keep practising";

  const dispatch = createEventDispatcher<{ close: void }>();
  const uid = `sr-cel-${++celSeq}`;

  let index = 0;
  let playKey = 0;
  let lastBatch: CelebrationBadge[] = [];
  let audioCtx: AudioContext | null = null;

  const HALOS: Record<string, { halo: string; ring: string }> = {
    peach:  { halo: "rgba(255, 181, 150, 0.56)", ring: "#d96c43" },
    mint:   { halo: "rgba(142, 221, 192, 0.56)", ring: "#278f69" },
    butter: { halo: "rgba(255, 224, 112, 0.64)", ring: "#c79000" },
    sky:    { halo: "rgba(153, 204, 255, 0.56)", ring: "#2d77cf" },
    tint:   { halo: "rgba(183, 208, 255, 0.56)", ring: "#3b6fd8" },
  };

  const SPARKS = [
    { glyph: "✦", angle: -45, rx: 76, ry: 52, size: 12, delay: 650, rot: 45 },
    { glyph: "♪", angle: 0,   rx: 94, ry: 60, size: 14, delay: 680, rot: -35 },
    { glyph: "★", angle: 45,  rx: 76, ry: 52, size: 13, delay: 710, rot: 45 },
    { glyph: "♫", angle: 90,  rx: 88, ry: 60, size: 14, delay: 740, rot: -40 },
    { glyph: "✦", angle: 135, rx: 76, ry: 52, size: 12, delay: 770, rot: 45 },
    { glyph: "♪", angle: 180, rx: 94, ry: 60, size: 14, delay: 800, rot: -35 },
    { glyph: "★", angle: 225, rx: 76, ry: 52, size: 13, delay: 830, rot: 45 },
    { glyph: "✦", angle: 270, rx: 86, ry: 58, size: 12, delay: 860, rot: -40 },
  ].map((s, i) => {
    const rad = (s.angle * Math.PI) / 180;
    return {
      ...s,
      dx: `${(Math.cos(rad) * s.rx).toFixed(1)}px`,
      dy: `${(Math.sin(rad) * s.ry).toFixed(1)}px`,
      colorIdx: i,
    };
  });

  function scallopPath(pts: number, rOut: number, rIn: number, cy = 46): string {
    let d = "";
    for (let i = 0; i < pts * 2; i++) {
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const r = i % 2 === 0 ? rOut : rIn;
      const x = 50 + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      d += i === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : ` L${x.toFixed(1)},${y.toFixed(1)}`;
    }
    return `${d} Z`;
  }

  function audioBusyOrReduced(): boolean {
    if (typeof window === "undefined") return true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
    try {
      const t = tuner.get();
      if (t.metronomeRunning || t.engineStatus === "running" || get(droneOn)) return true;
    } catch {}
    return false;
  }

  function playChime() {
    if (audioBusyOrReduced()) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") void audioCtx.resume();
      const now = audioCtx.currentTime;
      const notes = [
        { f: 523.25, t: 0.12, d: 0.18, g: 0.04 },
        { f: 659.25, t: 0.42, d: 0.22, g: 0.05 },
        { f: 783.99, t: 0.60, d: 0.44, g: 0.07 },
        { f: 1046.5, t: 0.66, d: 0.62, g: 0.08 },
      ];
      for (const n of notes) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(n.f, now + n.t);
        gain.gain.setValueAtTime(0.0001, now + n.t);
        gain.gain.linearRampToValueAtTime(n.g, now + n.t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.d + 0.04);
      }
    } catch {}
  }

  $: if (badges !== lastBatch) {
    const prev = lastBatch;
    lastBatch = badges;
    const prevCur = prev[index];
    const nextCur = badges[index];
    const appendedToOpen =
      prev.length > 0 &&
      badges.length >= prev.length &&
      prevCur &&
      nextCur &&
      prevCur.badgeId === nextCur.badgeId &&
      prevCur.level === nextCur.level;
    if (!appendedToOpen) {
      index = 0;
      if (badges.length > 0) {
        playKey += 1;
        playChime();
      }
    }
  }

  $: current = badges[index] ?? null;
  $: meta = current ? badgeMeta(current.badgeId) : null;
  $: isTeacher = meta?.kind === "teacher";
  $: isMax = meta?.kind === "levelled" && meta.maxLevel !== null && current !== null && current.level >= meta.maxLevel;
  $: kicker = !current
    ? ""
    : isTeacher
    ? "From your teacher"
    : isMax
    ? "Max level reached!"
    : meta?.kind === "levelled" && current.level > 1
    ? "Badge levelled up"
    : meta?.kind === "once"
    ? "Skill badge earned"
    : "New badge unlocked";
  $: palette = current ? HALOS[current.colour] ?? HALOS.tint : HALOS.tint;
  $: sparkColors = [palette.ring, "#eab308", "#2f6fe0", "#278f69", "#d96c43"];
  $: backSealPath = scallopPath(isTeacher ? 18 : 14, 41, 36.8, 46);
  $: hasMore = index + 1 < badges.length;

  function nextOrClose() {
    if (hasMore) {
      index += 1;
      playKey += 1;
      playChime();
    } else {
      dispatch("close");
    }
  }

  function dismiss() {
    dispatch("close");
  }
</script>

{#if current}
  <dialog
    class="sr-modal spot-veil print:hidden"
    use:modal={{ onClose: dismiss }}
    aria-labelledby="{uid}-title"
  >
    {#key playKey}
      <div
        class="spot-card"
        style="--halo-color: {palette.halo}; --ring-color: {palette.ring};"
      >
        <div class="spot-hero" aria-hidden="true">
          <div class="clipped-rays"></div>
          <div class="land-ring"></div>

          <div class="coin-scene">
            <div class="coin-flipper">
              <div class="coin-face">
                <BadgeMedal
                  badgeId={current.badgeId}
                  icon={current.icon}
                  colour={current.colour}
                  level={meta?.kind === "levelled" ? current.level : null}
                  maxLevel={meta?.maxLevel ?? null}
                  kind={meta?.kind ?? "once"}
                  size={112}
                />
                <div class="foil-sweep"></div>
              </div>
              <div class="coin-face coin-back">
                <svg width="106" height="106" viewBox="0 0 100 102" focusable="false">
                  <defs>
                    <linearGradient id="{uid}-bk-bg" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="#243353" />
                      <stop offset="100%" stop-color="#15213a" />
                    </linearGradient>
                    <linearGradient id="{uid}-bk-gold" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="#fff0a6" />
                      <stop offset="50%" stop-color="#eab308" />
                      <stop offset="100%" stop-color="#b47b09" />
                    </linearGradient>
                  </defs>
                  <path
                    d={backSealPath}
                    fill="url(#{uid}-bk-bg)"
                    stroke="url(#{uid}-bk-gold)"
                    stroke-width="3"
                    stroke-linejoin="round"
                  />
                  <circle
                    cx="50"
                    cy="46"
                    r="29"
                    fill="none"
                    stroke="#ffefa8"
                    stroke-opacity="0.35"
                    stroke-width="1.6"
                    stroke-dasharray="3 3"
                  />
                  <text
                    x="50"
                    y="61"
                    text-anchor="middle"
                    font-size="42"
                    fill="#ffefa8"
                    font-family="Georgia, serif"
                  >𝄞</text>
                </svg>
              </div>
            </div>
          </div>

          {#each SPARKS as s}
            <span
              class="spark"
              style="color: {sparkColors[s.colorIdx % sparkColors.length]}; font-size: {s.size}px; --dx: {s.dx}; --dy: {s.dy}; --rot: {s.rot}deg; --delay: {s.delay}ms;"
            >{s.glyph}</span>
          {/each}
        </div>

        <div class="spot-body">
          {#if badges.length > 1}
            <span class="queue-pill">{index + 1} of {badges.length}</span>
          {/if}
          <div class="spot-kicker">{kicker}</div>
          <h2 id="{uid}-title" class="spot-title">{current.name}</h2>
          <p class="spot-desc">{current.says}</p>
          <div class="spot-actions">
            <button type="button" class="sr-btn spot-cta" on:click={nextOrClose}>
              {hasMore ? "Next badge" : ctaLabel}
            </button>
            <a class="spot-link" href="/badges" on:click={dismiss}>View all badges</a>
          </div>
        </div>
      </div>
    {/key}
  </dialog>
{/if}

<style>
  .spot-veil {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    background: rgba(15, 23, 42, 0.56);
    backdrop-filter: blur(4px);
    animation: veil-in 240ms ease both;
  }
  @keyframes veil-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .spot-card {
    position: relative;
    width: min(20.5rem, calc(100vw - 2rem));
    background: var(--sr-raise);
    color: var(--sr-ink);
    border: 1px solid var(--sr-hairline);
    border-radius: 28px;
    overflow: hidden;
    box-shadow: 0 26px 60px -16px rgba(10, 18, 36, 0.52);
    text-align: center;
    animation: card-enter 340ms cubic-bezier(0.22, 1.22, 0.36, 1) both;
  }
  @keyframes card-enter {
    0% { opacity: 0; transform: scale(0.9) translateY(14px); }
    100% { opacity: 1; transform: scale(1) translateY(0); }
  }

  .spot-hero {
    position: relative;
    height: 164px;
    display: grid;
    place-items: center;
    overflow: hidden;
  }

  /* Option 3: Soft feathered rays strictly clipped inside .spot-hero */
  .clipped-rays {
    position: absolute;
    width: 224px;
    height: 224px;
    border-radius: 999px;
    background: repeating-conic-gradient(
      from 0deg,
      var(--halo-color) 0deg 14deg,
      transparent 14deg 30deg
    );
    -webkit-mask-image: radial-gradient(circle, rgba(0, 0, 0, 0.68) 18%, rgba(0, 0, 0, 0.22) 52%, transparent 72%);
    mask-image: radial-gradient(circle, rgba(0, 0, 0, 0.68) 18%, rgba(0, 0, 0, 0.22) 52%, transparent 72%);
    opacity: 0;
    pointer-events: none;
    animation: rays-in 520ms ease 460ms forwards, rays-spin 18s linear infinite;
  }
  @keyframes rays-in {
    to { opacity: 0.78; }
  }
  @keyframes rays-spin {
    to { transform: rotate(360deg); }
  }

  .land-ring {
    position: absolute;
    width: 98px;
    height: 98px;
    border-radius: 999px;
    border: 2.5px solid var(--ring-color);
    opacity: 0;
    pointer-events: none;
    animation: ring-pop 640ms cubic-bezier(0.16, 0.88, 0.32, 1) 660ms forwards;
  }
  @keyframes ring-pop {
    0% { transform: scale(0.75); opacity: 0.9; }
    100% { transform: scale(1.68); opacity: 0; }
  }

  .coin-scene {
    perspective: 900px;
    width: 112px;
    height: 112px;
    position: relative;
    z-index: 3;
  }
  .coin-flipper {
    width: 100%;
    height: 100%;
    position: relative;
    transform-style: preserve-3d;
    animation: clear-flip 1050ms cubic-bezier(0.22, 1, 0.36, 1) 90ms both;
  }
  @keyframes clear-flip {
    0%   { opacity: 0; transform: translateY(18px) scale(0.72) rotateY(180deg); }
    20%  { opacity: 1; transform: translateY(0px)  scale(0.96) rotateY(180deg); }
    32%  { opacity: 1; transform: translateY(-2px) scale(0.98) rotateY(180deg); }
    62%  { opacity: 1; transform: translateY(-9px) scale(1.11) rotateY(65deg); }
    84%  { opacity: 1; transform: translateY(2px)  scale(1.03) rotateY(-7deg); }
    100% { opacity: 1; transform: translateY(0px)  scale(1)    rotateY(0deg); }
  }
  .coin-face {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
  }
  .coin-back {
    transform: rotateY(180deg);
  }

  .foil-sweep {
    position: absolute;
    inset: 4px;
    pointer-events: none;
    overflow: hidden;
    border-radius: 999px;
  }
  .foil-sweep::after {
    content: "";
    position: absolute;
    top: -15%;
    left: -80%;
    width: 44%;
    height: 130%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.8), transparent);
    transform: skewX(-24deg);
    animation: glint-pass 620ms ease-in-out 760ms forwards;
  }
  @keyframes glint-pass {
    0% { left: -80%; }
    100% { left: 165%; }
  }

  .spark {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 4;
    font-weight: 800;
    pointer-events: none;
    opacity: 0;
    animation: spark-pop 760ms cubic-bezier(0.16, 0.88, 0.32, 1) var(--delay, 650ms) forwards;
  }
  @keyframes spark-pop {
    0%   { opacity: 0; transform: translate(0, 0) scale(0.35) rotate(0deg); }
    24%  { opacity: 1; }
    82%  { opacity: 0.95; }
    100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(1) rotate(var(--rot)); }
  }

  .spot-body {
    padding: 4px 22px 22px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
  }
  .queue-pill {
    font-size: 11px;
    font-weight: 800;
    padding: 2px 9px;
    border-radius: 999px;
    background: var(--sr-track);
    color: var(--sr-muted);
    margin-bottom: 2px;
  }
  .spot-kicker {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--sr-muted);
    animation: text-in 320ms ease 540ms both;
  }
  .spot-title {
    font-family: var(--sr-font-display);
    font-size: 22px;
    font-weight: 600;
    line-height: 1.18;
    color: var(--sr-ink);
    margin: 0;
    animation: text-in 340ms ease 600ms both;
  }
  .spot-desc {
    font-size: 13.5px;
    color: var(--sr-muted);
    line-height: 1.38;
    margin: 0;
    animation: text-in 340ms ease 650ms both;
  }
  .spot-actions {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    animation: text-in 340ms ease 720ms both;
  }
  .spot-cta {
    padding: 9px 24px;
    cursor: pointer;
  }
  .spot-link {
    font-size: 12.5px;
    font-weight: 700;
    color: var(--sr-action-fg);
    text-decoration: underline;
  }

  @keyframes text-in {
    from { opacity: 0; transform: translateY(7px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: reduce) {
    .spot-veil,
    .spot-card,
    .coin-flipper,
    .spot-kicker,
    .spot-title,
    .spot-desc,
    .spot-actions {
      animation: none;
      opacity: 1;
      transform: none;
    }
    .clipped-rays {
      animation: none;
      opacity: 0.65;
    }
    .land-ring,
    .foil-sweep::after,
    .spark {
      display: none;
    }
  }
</style>
