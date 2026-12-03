<script lang="ts">
  import { onMount } from "svelte";
  import Award from "lucide-svelte/icons/award";
  import ChevronDown from "lucide-svelte/icons/chevron-down";
  import Flame from "lucide-svelte/icons/flame";
  import ShieldCheck from "lucide-svelte/icons/shield-check";
  import Sparkles from "lucide-svelte/icons/sparkles";
  import Trophy from "lucide-svelte/icons/trophy";
  import Users from "lucide-svelte/icons/users";
  import TrendingDown from "lucide-svelte/icons/trending-down";
  import { modal } from "../lib/modal";
  import {
    ASSIGNMENT_POINTS, DAILY_SLOWDOWN, EARLY_POINTS, EXERCISE_POINTS, GAME_DAILY_CAP, GAME_PASS, GAME_PERFECT,
    GRACE_MIN_STREAK, GRADE_BONUS_100, GRADE_BONUS_80, GRADED_POINTS, NEW_BEST_POINTS, TIME_POINTS_PER_DAY,
  } from "../lib/points";
  import BadgeMedal from "./BadgeMedal.svelte";
  import BadgeCelebration, { type CelebrationBadge } from "./BadgeCelebration.svelte";

  /**
   * A student's week (points.ts): points, school-day streak (with monthly
   * grace-day protection), place, multi-class switcher, class leaderboard,
   * Ensemble goal celebration, Monday podium recap, and "How points work".
   * Shows nothing for anyone points are not on for.
   */
  export let fullWidth = false;

  type LastWeek = {
    week: string;
    weekLabel: string;
    top: { name: string; points: number }[];
    total: number;
    goal: number;
    reached: boolean;
    extras: { streak?: { name: string; days: number }; improved?: { name: string } };
  };

  type Week = {
    on: true;
    classId?: string;
    className: string;
    classes?: { id: string; name: string }[];
    points: number;
    place: number | null;
    behind: number | null;
    level?: number;
    gamePoints?: boolean;
    badgeCount?: { earned: number; total: number };
    streak: number;
    graceProtected?: boolean;
    graceAvailable?: boolean;
    streakDays: number[];
    leaderboard: { place: number; name: string; points: number; me: boolean }[] | null;
    goal: { total: number; goal: number };
    lastWeek?: LastWeek | null;
    newBadges: CelebrationBadge[];
  };
  let week: Week | null = null;
  let celebrating: CelebrationBadge[] = [];
  let celebratedOnce = false;
  let rulesOpen = false;
  let switching = false;

  const todayIndex = (new Date().getDay() + 6) % 7;
  const isSchoolToday = todayIndex < 5;
  // Auto-expand last week's recap on Monday & Tuesday so the weekly reset feels like an event.
  let recapOpen = todayIndex <= 1;

  const localDay = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  async function loadWeek(classId?: string) {
    switching = !!classId;
    try {
      const qs = new URLSearchParams({ day: localDay() });
      if (classId) qs.set("classId", classId);
      const res = await fetch(`/api/points/me?${qs.toString()}`);
      const data = await res.json();
      if (res.ok && data.on) {
        week = data;
        if (!celebratedOnce && data.newBadges?.length) {
          celebratedOnce = true;
          celebrating = data.newBadges;
        }
      }
    } catch {}
    switching = false;
  }

  onMount(() => void loadWeek());

  const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
  const medal = (p: number) => (p === 1 ? "m1" : p === 2 ? "m2" : p === 3 ? "m3" : "");
  $: pct = week ? Math.min(100, Math.round((week.goal.total / Math.max(1, week.goal.goal)) * 100)) : 0;
  $: goalReached = pct >= 100;
  $: practisedToday = !!week && isSchoolToday && week.streakDays.includes(todayIndex);
  $: streakHint = week?.graceProtected
    ? "Grace day active — practise today to save your streak!"
    : !isSchoolToday
    ? "Weekends never break it"
    : practisedToday
    ? "Today's streak is safe!"
    : "Practise today to keep your streak going";
</script>

<BadgeCelebration badges={celebrating} ctaLabel="Awesome!" on:close={() => (celebrating = [])} />

{#if week}
  <section class="card" class:full={fullWidth} aria-labelledby="week-h">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="week-h" class="font-display text-2xl font-bold text-sr-ink">This week</h2>
      <span class="text-sm text-sr-muted">{week.className} · resets Monday</span>
    </div>

    {#if week.classes && week.classes.length > 1}
      <div class="class-switch" role="tablist" aria-label="Switch class">
        {#each week.classes as c (c.id)}
          <button
            type="button"
            role="tab"
            class="sr-tok text-xs py-1 px-3 {week.classId === c.id ? 'sr-on' : ''}"
            aria-selected={week.classId === c.id}
            disabled={switching}
            on:click={() => loadWeek(c.id)}
          >{c.name}</button>
        {/each}
      </div>
    {/if}

    {#each week.newBadges as b (b.badgeId + b.level)}
      <a class="newbadge" href="/badges">
        <BadgeMedal badgeId={b.badgeId} icon={b.icon} colour={b.colour} level={b.level} size={54} />
        <span><span class="block text-xs font-extrabold text-sr-muted">NEW BADGE</span><span class="block font-display text-lg leading-tight text-sr-ink">{b.name}</span><span class="block text-xs text-sr-muted">{b.says}</span></span>
      </a>
    {/each}

    <div class="stats">
      <div class="stat bg-sr-butter text-sr-butter-ink"><span class="lbl">POINTS</span><b>{week.points}</b></div>
      <div class="stat bg-sr-peach text-sr-peach-ink"><span class="lbl">STREAK</span><b class="flex items-center gap-1"><Flame size={22} />{week.streak}</b></div>
      <div class="stat bg-sr-sky text-sr-sky-ink"><span class="lbl">PLACE</span><b>{week.place ? ordinal(week.place) : "–"}</b></div>
    </div>

    <div class="days-box bg-sr-peach text-sr-peach-ink">
      <div class="flex flex-wrap justify-between gap-2"><span class="text-sm font-extrabold">School days this week</span><span class="text-xs font-bold">{streakHint}</span></div>
      <div class="flex flex-wrap items-center justify-between gap-2 mt-1.5">
        <div class="days">
          {#each ["M", "T", "W", "T", "F"] as d, i}
            <span class="day" class:on={week.streakDays.includes(i)} class:today={i === todayIndex && !week.streakDays.includes(i)}>{d}</span>
          {/each}
        </div>
        {#if week.graceProtected}
          <span class="grace-chip active"><ShieldCheck size={13} aria-hidden="true" /> Grace day active</span>
        {:else if week.graceAvailable}
          <span class="grace-chip" title="Miss 1 school day this month without losing your streak"><ShieldCheck size={13} aria-hidden="true" /> Sick-day pass ready</span>
        {/if}
      </div>
    </div>

    {#if week.leaderboard}
      <div class="flex items-baseline justify-between gap-2 mt-4 mb-1">
        <h3 class="font-display text-lg font-bold text-sr-ink">Leaderboard</h3>
        {#if week.behind !== null && week.place}<span class="text-xs text-sr-muted">{week.behind} points behind {ordinal(week.place - 1)}</span>{/if}
      </div>
      {#if week.leaderboard.length}
        <ol class="lb">
          {#each week.leaderboard as r (r.place)}
            <li class:me={r.me}>
              {#if medal(r.place)}<span class="medal {medal(r.place)}">{r.place}</span>{:else}<span class="rk">{r.place}</span>{/if}
              <span class="nm">{r.name}</span><span class="pt">{r.points}</span>
            </li>
          {/each}
          {#if week.place && week.place > 10}
            <li class="gap">⋯</li>
            <li class="me"><span class="rk">{week.place}</span><span class="nm">You</span><span class="pt">{week.points}</span></li>
          {/if}
        </ol>
      {:else}
        <p class="text-sm text-sr-muted">Nobody has points yet this week. Read an exercise to be first.</p>
      {/if}
    {/if}

    <div class="goal-wrap mt-4" class:reached={goalReached}>
      <div class="flex justify-between text-sm mb-1.5">
        <span class="font-extrabold flex items-center gap-1.5">
          {#if goalReached}<Sparkles size={15} aria-hidden="true" />{:else}<Users size={15} aria-hidden="true" />{/if}
          Class goal
        </span>
        <span class="tabular-nums font-bold opacity-85">{week.goal.total.toLocaleString()} of {week.goal.goal.toLocaleString()}</span>
      </div>
      <div class="goal"><i style="width:{pct}%"></i></div>
      <p class="text-xs mt-1.5 font-semibold opacity-90">
        {goalReached ? "Goal reached! Everyone who practised earns the Ensemble badge when the week wraps." : "Reach it together and everyone gets the Ensemble badge."}
      </p>
    </div>

    {#if week.lastWeek && week.lastWeek.top.length}
      <div class="recap">
        <button type="button" class="recap-toggle" aria-expanded={recapOpen} on:click={() => (recapOpen = !recapOpen)}>
          <span class="inline-flex items-center gap-1.5">
            <Trophy size={15} aria-hidden="true" />
            <span>Last week's podium</span>
            <span class="recap-dates">· {week.lastWeek.weekLabel}</span>
          </span>
          <ChevronDown size={15} class="transition-transform {recapOpen ? 'rotate-180' : ''}" />
        </button>
        {#if recapOpen}
          <div class="recap-body">
            <div class="podium">
              {#each [week.lastWeek.top[1], week.lastWeek.top[0], week.lastWeek.top[2]] as p, i}
                {@const place = [2, 1, 3][i]}
                {#if p}
                  <div class="pod pod-{place}">
                    <span class="pod-who">{p.name}</span>
                    <span class="pod-pts">{p.points.toLocaleString()}</span>
                    <div class="pod-step">{place}</div>
                  </div>
                {/if}
              {/each}
            </div>
            {#if week.lastWeek.reached || week.lastWeek.extras.streak || week.lastWeek.extras.improved}
              <div class="recap-extras">
                {#if week.lastWeek.reached}<span class="recap-pill mint">Ensemble goal reached!</span>{/if}
                {#if week.lastWeek.extras.streak}<span class="recap-pill">Longest streak: {week.lastWeek.extras.streak.name} ({week.lastWeek.extras.streak.days}d)</span>{/if}
                {#if week.lastWeek.extras.improved}<span class="recap-pill">Most improved: {week.lastWeek.extras.improved.name}</span>{/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    <div class="actions">
      <a class="badges-btn" href="/badges">
        <Award size={16} aria-hidden="true" />
        <span>My badges</span>
        {#if week.badgeCount}<span class="badges-ct">{week.badgeCount.earned} of {week.badgeCount.total}</span>{/if}
      </a>
      <button class="sr-btn-quiet text-sm" on:click={() => (rulesOpen = true)}>How points work</button>
    </div>
  </section>

  {#if rulesOpen}
    <dialog class="sr-modal rules-veil" use:modal={{ onClose: () => (rulesOpen = false) }} aria-labelledby="rules-h">
      <div class="card rules">
        <h2 id="rules-h" class="font-display text-xl font-bold text-sr-ink">How points work</h2>
        <p class="text-sm text-sr-muted">Points come from reading new music at your level. Doing the same easy thing again and again earns less and less.</p>
        <div class="level-note">
          {#if week.level}
            Your current level: <b>Step {week.level}</b>
          {:else}
            Your level isn't set yet — practise 3 exercises on any step to set it.
          {/if}
        </div>
        <table>
          <tbody>
            <tr><td>Exercise at your level or harder</td><td>{EXERCISE_POINTS.level}</td></tr>
            <tr><td>Exercise a few steps easier (review)</td><td>{EXERCISE_POINTS.review}</td></tr>
            <tr><td>Exercise much easier than your level</td><td>{EXERCISE_POINTS.easy}</td></tr>
            <tr><td>Exercise with your own settings</td><td>{EXERCISE_POINTS.own}</td></tr>
            <tr><td>Graded try (sing or clap)<div class="sub">+{GRADE_BONUS_80} more for 80% or better, +{GRADE_BONUS_100} for 100%, at your level</div></td><td>{GRADED_POINTS}</td></tr>
            <tr><td>New best score on a step</td><td>{NEW_BEST_POINTS}</td></tr>
            <tr><td>Assignment finished<div class="sub">+{EARLY_POINTS} more if it's 2 days early</div></td><td>{ASSIGNMENT_POINTS}</td></tr>
            {#if week.gamePoints}
              <tr><td>Ear-training games<div class="sub">{GAME_PASS}+ right to count, +{GAME_PERFECT} for all right, up to {GAME_DAILY_CAP} a day</div></td><td>1 a right answer</td></tr>
            {/if}
            <tr><td>Practice time<div class="sub">up to {TIME_POINTS_PER_DAY} a day</div></td><td>1 a minute</td></tr>
          </tbody>
        </table>
        <div class="repeat bg-sr-mint text-sr-mint-ink text-sm">
          <div class="font-extrabold flex items-center gap-1"><ShieldCheck size={16} /> Monthly sick-day pass</div>
          Once your streak reaches {GRACE_MIN_STREAK} school days, you automatically get 1 grace day per month so a single missed school day won't reset your streak.
        </div>
        <div class="repeat bg-sr-brass-bg text-sr-brass text-sm">
          <div class="font-extrabold flex items-center gap-1"><TrendingDown size={16} /> Less for repeats</div>
          The same step or level earns full points 3 times a day, then half, then a quarter, then nothing after 10. After {DAILY_SLOWDOWN} points in a day, everything counts half. An exercise counts after 20 seconds of practice on it, and grade bonuses only count once per exercise.
        </div>
        <button class="sr-btn self-end" on:click={() => (rulesOpen = false)}>Got it</button>
      </div>
    </dialog>
  {/if}
{/if}

<style>
  .card { width: 100%; max-width: 32rem; background: var(--sr-raise); border: 1px solid var(--sr-hairline); border-radius: 28px; padding: 20px; box-shadow: var(--sr-card-shadow); display: flex; flex-direction: column; }
  .card.full { max-width: none; }
  .class-switch { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--sr-hairline-2); }
  .badges-btn { display: inline-flex; align-items: center; gap: 7px; padding: 7px 14px; border-radius: 999px; background: var(--sr-tint); color: var(--sr-action-fg); font-size: 13.5px; font-weight: 800; text-decoration: none; transition: filter 120ms ease; }
  .badges-btn:hover { filter: brightness(0.96); }
  .badges-ct { font-size: 11.5px; font-weight: 800; padding: 1px 7px; border-radius: 999px; background: color-mix(in srgb, var(--sr-action-fg) 14%, transparent); }
  .level-note { border-radius: 14px; padding: 9px 12px; background: var(--sr-tint); color: var(--sr-action-fg); font-size: 13px; font-weight: 700; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 0; }
  .stat { border-radius: 18px; padding: 10px 12px; }
  .stat .lbl { font-size: 11px; font-weight: 800; }
  .stat b { display: block; font-family: var(--sr-font-display); font-size: 26px; line-height: 1.15; }
  .days-box { border-radius: 18px; padding: 10px 14px; }
  .days { display: flex; gap: 6px; }
  .day { width: 26px; height: 26px; border-radius: 999px; display: grid; place-items: center; font-size: 11px; font-weight: 800; background: color-mix(in srgb, var(--sr-raise) 55%, transparent); }
  .day.on { background: var(--sr-peach-ink); color: var(--sr-peach); }
  .day.today { outline: 2px dashed var(--sr-peach-ink); background: transparent; }
  .grace-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: color-mix(in srgb, var(--sr-raise) 65%, transparent); color: var(--sr-peach-ink); }
  .grace-chip.active { background: var(--sr-peach-ink); color: var(--sr-butter); }
  .lb { list-style: none; margin: 0; padding: 0; }
  .lb li { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 14px; font-weight: 700; color: var(--sr-ink); }
  .lb .me { background: var(--sr-tint); }
  .lb .gap { justify-content: center; color: var(--sr-faint); padding: 0; }
  .rk { width: 26px; text-align: center; font-family: var(--sr-font-display); color: var(--sr-muted); }
  .medal { width: 26px; height: 26px; border-radius: 999px; display: grid; place-items: center; font-family: var(--sr-font-display); font-size: 13px; }
  .m1 { background: var(--sr-butter); color: var(--sr-butter-ink); }
  .m2 { background: var(--sr-track); color: var(--sr-ink-2); }
  .m3 { background: var(--sr-peach); color: var(--sr-peach-ink); }
  .nm { flex: 1; }
  .pt { font-variant-numeric: tabular-nums; color: var(--sr-ink-2); }
  .goal-wrap { color: var(--sr-ink); }
  .goal-wrap.reached { background: linear-gradient(135deg, var(--sr-mint), var(--sr-butter)); color: var(--sr-mint-ink); border-radius: 18px; padding: 12px 14px; }
  .goal { height: 14px; background: var(--sr-track); border-radius: 999px; overflow: hidden; }
  .goal-wrap.reached .goal { background: color-mix(in srgb, var(--sr-raise) 55%, transparent); }
  .goal i { display: block; height: 100%; background: linear-gradient(90deg, var(--sr-mint), color-mix(in srgb, var(--sr-mint-ink) 45%, var(--sr-mint))); border-radius: 999px; }
  .goal-wrap.reached .goal i { background: var(--sr-mint-ink); }
  .recap { margin-top: 14px; border-radius: 18px; background: var(--sr-track); padding: 10px 12px; }
  .recap-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; border: 0; background: transparent; color: var(--sr-ink); font-size: 13px; font-weight: 800; cursor: pointer; padding: 2px 0; }
  .recap-dates { font-weight: 700; color: var(--sr-muted); }
  .recap-body { margin-top: 10px; display: flex; flex-direction: column; gap: 10px; }
  .podium { display: flex; align-items: flex-end; justify-content: center; gap: 8px; padding-top: 4px; }
  .pod { flex: 1; max-width: 7.5rem; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
  .pod-who { font-size: 12.5px; font-weight: 800; color: var(--sr-ink); line-height: 1.15; }
  .pod-pts { font-size: 11px; font-weight: 700; color: var(--sr-muted); font-variant-numeric: tabular-nums; }
  .pod-step { width: 100%; border-radius: 12px 12px 4px 4px; display: grid; place-items: center; font-family: var(--sr-font-display); font-size: 18px; font-weight: 700; margin-top: 3px; }
  .pod-1 .pod-step { height: 52px; background: var(--sr-butter); color: var(--sr-butter-ink); }
  .pod-2 .pod-step { height: 38px; background: var(--sr-sky); color: var(--sr-sky-ink); }
  .pod-3 .pod-step { height: 28px; background: var(--sr-peach); color: var(--sr-peach-ink); }
  .recap-extras { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .recap-pill { font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: var(--sr-raise); color: var(--sr-ink-2); }
  .recap-pill.mint { background: var(--sr-mint); color: var(--sr-mint-ink); }
  .newbadge { display: flex; align-items: center; gap: 12px; margin-top: 12px; padding: 10px; border-radius: 18px; background: var(--sr-track); text-decoration: none; }
  .rules-veil { display: flex; align-items: center; justify-content: center; padding: 1rem; background: color-mix(in srgb, var(--sr-ink) 28%, transparent); }
  .rules { gap: 10px; max-height: calc(100dvh - 2rem); overflow: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; color: var(--sr-ink); }
  td { padding: 8px 4px; border-top: 1px solid var(--sr-hairline); vertical-align: top; }
  td:last-child { text-align: right; font-weight: 800; white-space: nowrap; }
  .sub { font-size: 12px; color: var(--sr-muted); }
  .repeat { border-radius: 16px; padding: 12px 14px; }
</style>
