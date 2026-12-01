<script context="module" lang="ts">
  let seq = 0;
</script>

<script lang="ts">
  import Flame from "lucide-svelte/icons/flame";
  import Clock from "lucide-svelte/icons/clock";
  import Music from "lucide-svelte/icons/music";
  import Target from "lucide-svelte/icons/target";
  import Sparkles from "lucide-svelte/icons/sparkles";
  import Mountain from "lucide-svelte/icons/mountain";
  import CalendarCheck from "lucide-svelte/icons/calendar-check";
  import Crown from "lucide-svelte/icons/crown";
  import Users from "lucide-svelte/icons/users";
  import KeyRound from "lucide-svelte/icons/key-round";
  import Music2 from "lucide-svelte/icons/music-2";
  import BadgeCheck from "lucide-svelte/icons/badge-check";
  import Drum from "lucide-svelte/icons/drum";
  import Crosshair from "lucide-svelte/icons/crosshair";
  import Hand from "lucide-svelte/icons/hand";
  import Moon from "lucide-svelte/icons/moon";
  import Waves from "lucide-svelte/icons/waves";
  import Anchor from "lucide-svelte/icons/anchor";
  import Trophy from "lucide-svelte/icons/trophy";
  import TrendingUp from "lucide-svelte/icons/trending-up";
  import RotateCcw from "lucide-svelte/icons/rotate-ccw";
  import Presentation from "lucide-svelte/icons/presentation";
  import Sunrise from "lucide-svelte/icons/sunrise";
  import Compass from "lucide-svelte/icons/compass";
  import Star from "lucide-svelte/icons/star";
  import Smile from "lucide-svelte/icons/smile";
  import HandHeart from "lucide-svelte/icons/hand-heart";
  import Award from "lucide-svelte/icons/award";
  import Ear from "lucide-svelte/icons/ear";
  import { badgeMeta, type BadgeKind, type Colour } from "../lib/badges";

  /**
   * A badge's Recital Medallion (badges.ts): scalloped pastel seal with an
   * embossed inner ring. Higher levels (3+) and max levels step up to a gold
   * foil edge with twin ribbon tails; one-time skills use a stitched inner
   * ring; teacher badges wear an 18-point rosette; locked badges stay grey
   * and dashed.
   */
  export let icon: string;
  export let colour: Colour | string = "tint";
  export let level: number | null = null;
  export let maxLevel: number | null = null;
  export let kind: BadgeKind | null = null;
  export let badgeId: string | null = null;
  export let locked = false;
  export let size = 76;

  const ICONS: Record<string, typeof Award> = {
    "flame": Flame,
    "ear": Ear,
    "clock": Clock,
    "music": Music,
    "target": Target,
    "sparkles": Sparkles,
    "mountain": Mountain,
    "calendar-check": CalendarCheck,
    "crown": Crown,
    "users": Users,
    "key-round": KeyRound,
    "music-2": Music2,
    "badge-check": BadgeCheck,
    "drum": Drum,
    "crosshair": Crosshair,
    "hand": Hand,
    "moon": Moon,
    "waves": Waves,
    "anchor": Anchor,
    "trophy": Trophy,
    "trending-up": TrendingUp,
    "rotate-ccw": RotateCcw,
    "presentation": Presentation,
    "sunrise": Sunrise,
    "compass": Compass,
    "star": Star,
    "smile": Smile,
    "hand-heart": HandHeart,
    "award": Award,
  };

  const uid = `sr-med-${++seq}`;

  function scallopPath(pts: number, rOut: number, rIn: number, cy: number): string {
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

  $: meta = badgeId ? badgeMeta(badgeId) : null;
  $: resolvedKind = kind ?? meta?.kind ?? (level ? "levelled" : "once");
  $: resolvedMax = maxLevel ?? meta?.maxLevel ?? null;
  $: isTeacher = resolvedKind === "teacher";
  $: isOnce = resolvedKind === "once";
  $: isMax = !locked && resolvedKind === "levelled" && level !== null && resolvedMax !== null && level >= resolvedMax;
  $: showLevelPill = !locked && resolvedKind === "levelled" && level !== null && level > 0;
  $: showTeacherPill = !locked && isTeacher;
  $: showRibbons = !locked && (isTeacher || isMax || (showLevelPill && level !== null && level >= 3));
  $: goldRim = !locked && (isTeacher || isMax || (showLevelPill && level !== null && level >= 3));
  $: cy = showRibbons ? 44 : 48;
  $: sealPath = scallopPath(isTeacher ? 18 : 14, 41, 36.8, cy);
  $: iconSize = Math.max(16, Math.round(size * 0.35));
  $: iconTopPct = ((showLevelPill || showTeacherPill ? cy - 3.5 : cy) / 102) * 100;
  $: starDots = !locked && (isMax || isTeacher)
    ? [-34, 0, 34].map((deg, idx) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        return {
          x: (50 + Math.cos(rad) * 32.5).toFixed(1),
          y: (cy + Math.sin(rad) * 32.5).toFixed(1),
          r: idx === 1 ? 2.5 : 1.85,
        };
      })
    : [];
</script>

<span
  class="medal {locked ? 'locked' : `c-${colour}`}"
  style="--s: {size}px"
  aria-hidden="true"
>
  <svg class="seal" viewBox="0 0 100 102" focusable="false">
    <defs>
      <radialGradient id="{uid}-rad" cx="34%" cy="26%" r="74%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity={locked ? 0 : 0.55} />
        <stop offset="52%" stop-color="var(--med-bg)" />
        <stop offset="100%" stop-color="var(--med-bg2)" />
      </radialGradient>
      <linearGradient id="{uid}-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff0a6" />
        <stop offset="48%" stop-color="#eab308" />
        <stop offset="100%" stop-color="#b47b09" />
      </linearGradient>
      <filter id="{uid}-sh" x="-16%" y="-16%" width="132%" height="138%">
        <feDropShadow dx="0" dy="3.5" stdDeviation="2.6" flood-color="#15213a" flood-opacity={locked ? 0.05 : 0.19} />
      </filter>
    </defs>

    {#if showRibbons}
      <g>
        <path
          d="M33 {cy + 27} L24 98 L37 91.5 L45 98 L47 {cy + 31} Z"
          fill={isTeacher ? "#d9981e" : "var(--med-deep)"}
          opacity="0.92"
        />
        <path
          d="M67 {cy + 27} L76 98 L63 91.5 L55 98 L53 {cy + 31} Z"
          fill={isTeacher ? "#b87d10" : "var(--med-deep)"}
          opacity="0.76"
        />
      </g>
    {/if}

    <g filter="url(#{uid}-sh)">
      <path
        d={sealPath}
        fill={locked ? "var(--med-locked-bg)" : `url(#${uid}-rad)`}
        stroke={locked ? "var(--med-locked-stroke)" : goldRim ? `url(#${uid}-gold)` : "var(--med-deep)"}
        stroke-width={locked ? 2.2 : goldRim ? 3 : 1.7}
        stroke-dasharray={locked ? "4 4" : undefined}
        stroke-linejoin="round"
      />
      <circle
        cx="50"
        cy={cy}
        r="29.5"
        fill="none"
        stroke={locked ? "var(--med-locked-stroke)" : goldRim ? "#b47b09" : "var(--med-ink)"}
        stroke-opacity={locked ? 0.55 : goldRim ? 0.42 : 0.22}
        stroke-width={isOnce ? 1.7 : 1.5}
        stroke-dasharray={isOnce ? "3.2 3.2" : undefined}
      />
      {#each starDots as dot}
        <circle cx={dot.x} cy={dot.y} r={dot.r} fill="#d9981e" />
      {/each}
    </g>

    {#if showLevelPill}
      <g transform="translate(50, {cy + 36})">
        <rect
          x="-21"
          y="-10"
          width="42"
          height="20"
          rx="10"
          fill={isMax ? "#15213a" : "var(--med-pill)"}
          stroke="var(--med-pill-border)"
          stroke-width="2.2"
        />
        <text
          x="0"
          y="3.8"
          text-anchor="middle"
          fill={isMax ? "#ffefa8" : "#ffffff"}
          font-size="10.2"
          font-weight="800"
          font-family="var(--sr-font-display, ui-rounded, system-ui, sans-serif)"
        >{isMax ? "★ MAX" : `LV ${level}`}</text>
      </g>
    {:else if showTeacherPill}
      <g transform="translate(50, {cy + 36})">
        <rect
          x="-27"
          y="-9.5"
          width="54"
          height="19"
          rx="9.5"
          fill="#15213a"
          stroke="var(--med-pill-border)"
          stroke-width="2"
        />
        <text
          x="0"
          y="3.5"
          text-anchor="middle"
          fill="#ffefa8"
          font-size="9"
          font-weight="800"
          font-family="var(--sr-font-display, ui-rounded, system-ui, sans-serif)"
        >TEACHER</text>
      </g>
    {/if}
  </svg>

  <span class="ico" style="top: {iconTopPct.toFixed(1)}%">
    <svelte:component this={ICONS[icon] ?? Award} size={iconSize} strokeWidth={2.2} />
  </span>
</span>

<style>
  .medal {
    position: relative;
    flex: none;
    width: var(--s);
    height: var(--s);
    display: inline-block;
    user-select: none;
    --med-bg: var(--sr-tint);
    --med-bg2: #b7d0ff;
    --med-deep: #3b6fd8;
    --med-ink: var(--sr-action-fg);
    --med-pill: #1e56c0;
    --med-pill-border: var(--sr-raise);
    --med-locked-bg: var(--sr-track);
    --med-locked-stroke: var(--sr-hairline);
  }
  .seal {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .ico {
    position: absolute;
    left: 50%;
    transform: translate(-50%, -50%);
    display: grid;
    place-items: center;
    color: var(--med-ink);
    pointer-events: none;
  }

  .locked {
    --med-ink: var(--sr-faint);
  }
  .c-mint {
    --med-bg: var(--sr-mint);
    --med-bg2: #8eddc0;
    --med-deep: #278f69;
    --med-ink: var(--sr-mint-ink);
    --med-pill: var(--sr-mint-ink);
  }
  .c-peach {
    --med-bg: var(--sr-peach);
    --med-bg2: #ffb596;
    --med-deep: #d96c43;
    --med-ink: var(--sr-peach-ink);
    --med-pill: var(--sr-peach-ink);
  }
  .c-butter {
    --med-bg: var(--sr-butter);
    --med-bg2: #ffe070;
    --med-deep: #c79000;
    --med-ink: var(--sr-butter-ink);
    --med-pill: var(--sr-butter-ink);
  }
  .c-sky {
    --med-bg: var(--sr-sky);
    --med-bg2: #99ccff;
    --med-deep: #2d77cf;
    --med-ink: var(--sr-sky-ink);
    --med-pill: var(--sr-sky-ink);
  }
  .c-tint {
    --med-bg: #dce8ff;
    --med-bg2: #b7d0ff;
    --med-deep: #3b6fd8;
    --med-ink: #1e56c0;
    --med-pill: #1e56c0;
  }
</style>
