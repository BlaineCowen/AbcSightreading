<script context="module" lang="ts">
  export type Milestone = {
    level: number;
    says: string;
    earned: boolean;
    earnedAt: string | null;
  };

  export type LevelledItem = {
    id: string;
    name: string;
    icon: string;
    colour: string;
    level: number;
    maxLevel: number;
    says: string;
    bar: number;
    progress: string;
    nextLevelNum: number | null;
    milestones: Milestone[];
  };

  export type OnceItem = {
    id: string;
    name: string;
    icon: string;
    colour: string;
    says: string;
    done: boolean;
    when: string | null;
  };

  export type TeacherItem = {
    key: string;
    badgeId: string;
    name: string;
    icon: string;
    colour: string;
    when: string;
  };
</script>

<script lang="ts">
  import Check from "lucide-svelte/icons/check";
  import Sparkles from "lucide-svelte/icons/sparkles";
  import X from "lucide-svelte/icons/x";
  import { modal } from "../lib/modal";
  import BadgeMedal from "./BadgeMedal.svelte";
  import BadgeCelebration, { type CelebrationBadge } from "./BadgeCelebration.svelte";

  /**
   * Interactive student badge wall (/badges): renders the server-computed badge
   * lists with All / Earned / To earn filtering, an "Almost there" spotlight,
   * a click-to-inspect detail dialog (with full milestone ladders & earned
   * dates), and a "Replay celebration" button for any earned medallion.
   */
  export let earnedCount: number;
  export let total: number;
  export let almostThere: LevelledItem[] = [];
  export let keepGoing: LevelledItem[] = [];
  export let skillsLevelled: LevelledItem[] = [];
  export let skillsOnce: OnceItem[] = [];
  export let effortOnce: OnceItem[] = [];
  export let given: TeacherItem[] = [];

  type Filter = "all" | "earned" | "locked";
  let filter: Filter = "all";

  type Inspect =
    | { kind: "levelled"; item: LevelledItem }
    | { kind: "once"; item: OnceItem }
    | { kind: "teacher"; item: TeacherItem };

  let inspected: Inspect | null = null;
  let replaying: CelebrationBadge[] = [];

  const matchLevelled = (x: LevelledItem, f: Filter) =>
    f === "all" || (f === "earned" && x.level > 0) || (f === "locked" && x.nextLevelNum !== null);
  const matchOnce = (x: OnceItem, f: Filter) =>
    f === "all" || (f === "earned" && x.done) || (f === "locked" && !x.done);
  const matchTeacher = (f: Filter) => f !== "locked";

  $: shownGiven = matchTeacher(filter) ? given : [];
  $: shownKeepGoing = keepGoing.filter((x) => matchLevelled(x, filter));
  $: shownSkillsLevelled = skillsLevelled.filter((x) => matchLevelled(x, filter));
  $: shownSkillsOnce = skillsOnce.filter((x) => matchOnce(x, filter));
  $: shownEffortOnce = effortOnce.filter((x) => matchOnce(x, filter));
  $: anyShown =
    shownGiven.length +
      shownKeepGoing.length +
      shownSkillsLevelled.length +
      shownSkillsOnce.length +
      shownEffortOnce.length >
    0;

  function replayCurrent() {
    if (!inspected) return;
    let badge: CelebrationBadge | null = null;
    if (inspected.kind === "levelled" && inspected.item.level > 0) {
      const it = inspected.item;
      badge = {
        badgeId: it.id,
        level: it.level,
        name: `${it.name}, level ${it.level}`,
        says: it.says,
        icon: it.icon,
        colour: it.colour,
      };
    } else if (inspected.kind === "once" && inspected.item.done) {
      const it = inspected.item;
      badge = { badgeId: it.id, level: 1, name: it.name, says: it.says, icon: it.icon, colour: it.colour };
    } else if (inspected.kind === "teacher") {
      const it = inspected.item;
      badge = { badgeId: it.badgeId, level: 1, name: it.name, says: `From your teacher · ${it.when}`, icon: it.icon, colour: it.colour };
    }
    inspected = null;
    if (badge) replaying = [badge];
  }
</script>

<BadgeCelebration badges={replaying} ctaLabel="Done" on:close={() => (replaying = [])} />

<div class="flex flex-col gap-6">
  {#if almostThere.length > 0}
    <section aria-labelledby="almost-h">
      <h2 id="almost-h" class="sect">Almost there</h2>
      <div class="almost-grid">
        {#each almostThere as x (x.id)}
          <button type="button" class="almost-card" on:click={() => (inspected = { kind: "levelled", item: x })}>
            <BadgeMedal badgeId={x.id} kind="levelled" icon={x.icon} colour={x.colour} level={x.level || null} maxLevel={x.maxLevel} locked={!x.level} size={62} />
            <span class="min-w-0 flex-1 flex flex-col gap-1 text-left">
              <span class="flex items-baseline justify-between gap-2">
                <span class="t truncate">{x.name}</span>
                <span class="text-xs font-extrabold text-sr-action-fg tabular-nums">{x.bar}%</span>
              </span>
              <span class="prog"><i style="width:{x.bar}%"></i></span>
              <span class="d">{x.progress}</span>
            </span>
          </button>
        {/each}
      </div>
    </section>
  {/if}

  <div class="filters" role="tablist" aria-label="Filter badges">
    <button type="button" class="sr-tab {filter === 'all' ? 'sr-on' : ''}" role="tab" aria-selected={filter === "all"} on:click={() => (filter = "all")}>All</button>
    <button type="button" class="sr-tab {filter === 'earned' ? 'sr-on' : ''}" role="tab" aria-selected={filter === "earned"} on:click={() => (filter = "earned")}>Earned ({earnedCount + given.length})</button>
    <button type="button" class="sr-tab {filter === 'locked' ? 'sr-on' : ''}" role="tab" aria-selected={filter === "locked"} on:click={() => (filter = "locked")}>To earn</button>
  </div>

  {#if shownGiven.length > 0}
    <section>
      <h2 class="sect">From your teacher</h2>
      <div class="grid">
        {#each shownGiven as g (g.key)}
          <button type="button" class="tile" on:click={() => (inspected = { kind: "teacher", item: g })}>
            <BadgeMedal badgeId={g.badgeId} kind="teacher" icon={g.icon} colour={g.colour} size={82} />
            <span class="t">{g.name}</span>
            <span class="d">From your teacher · {g.when}</span>
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if shownKeepGoing.length > 0}
    <section>
      <h2 class="sect">Keep going</h2>
      <div class="grid">
        {#each shownKeepGoing as x (x.id)}
          <button type="button" class="tile" on:click={() => (inspected = { kind: "levelled", item: x })}>
            <BadgeMedal badgeId={x.id} kind="levelled" icon={x.icon} colour={x.colour} level={x.level || null} maxLevel={x.maxLevel} locked={!x.level} size={82} />
            <span class="t">{x.name}</span>
            <span class="d">{x.says}</span>
            <span class="pips" aria-label="{x.level} of {x.maxLevel} levels earned">
              {#each x.milestones as m (m.level)}<span class="pip" class:on={m.earned}></span>{/each}
            </span>
            <span class="prog"><i style="width:{x.bar}%"></i></span>
            <span class="d">{x.progress}</span>
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if shownSkillsLevelled.length > 0 || shownSkillsOnce.length > 0}
    <section>
      <h2 class="sect">Skills</h2>
      <div class="grid">
        {#each shownSkillsLevelled as x (x.id)}
          <button type="button" class="tile" on:click={() => (inspected = { kind: "levelled", item: x })}>
            <BadgeMedal badgeId={x.id} kind="levelled" icon={x.icon} colour={x.colour} level={x.level || null} maxLevel={x.maxLevel} locked={!x.level} size={82} />
            <span class="t">{x.name}</span>
            <span class="d">{x.says}</span>
            <span class="pips" aria-label="{x.level} of {x.maxLevel} levels earned">
              {#each x.milestones as m (m.level)}<span class="pip" class:on={m.earned}></span>{/each}
            </span>
            <span class="prog"><i style="width:{x.bar}%"></i></span>
            <span class="d">{x.progress}</span>
          </button>
        {/each}
        {#each shownSkillsOnce as x (x.id)}
          <button type="button" class="tile" on:click={() => (inspected = { kind: "once", item: x })}>
            <BadgeMedal badgeId={x.id} kind="once" icon={x.icon} colour={x.colour} locked={!x.done} size={82} />
            <span class="t">{x.name}</span>
            <span class="d">{x.says}</span>
            {#if x.when}<span class="when">Earned {x.when}</span>{/if}
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if shownEffortOnce.length > 0}
    <section>
      <h2 class="sect">Effort</h2>
      <div class="grid">
        {#each shownEffortOnce as x (x.id)}
          <button type="button" class="tile" on:click={() => (inspected = { kind: "once", item: x })}>
            <BadgeMedal badgeId={x.id} kind="once" icon={x.icon} colour={x.colour} locked={!x.done} size={82} />
            <span class="t">{x.name}</span>
            <span class="d">{x.says}</span>
            {#if x.when}<span class="when">Earned {x.when}</span>{/if}
          </button>
        {/each}
      </div>
    </section>
  {/if}

  {#if !anyShown}
    <p class="sr-panel p-5 text-sm text-sr-muted text-center">
      {filter === "earned"
        ? "No badges earned yet. Practise an exercise to unlock your first one!"
        : `You've earned all ${total} badges!`}
    </p>
  {/if}
</div>

{#if inspected}
  <dialog class="sr-modal insp-veil" use:modal={{ onClose: () => (inspected = null) }} aria-labelledby="insp-title">
    <div class="insp-card">
      <button type="button" class="insp-x" aria-label="Close" on:click={() => (inspected = null)}><X size={18} /></button>

      {#if inspected.kind === "levelled"}
        {@const it = inspected.item}
        <BadgeMedal badgeId={it.id} kind="levelled" icon={it.icon} colour={it.colour} level={it.level || null} maxLevel={it.maxLevel} locked={!it.level} size={108} />
        <h2 id="insp-title" class="insp-title">{it.name}</h2>
        <p class="insp-sub">{it.progress}</p>
        <div class="prog max-w-[14rem]"><i style="width:{it.bar}%"></i></div>
        <ol class="ladder">
          {#each it.milestones as m (m.level)}
            <li class:done={m.earned} class:next={!m.earned && m.level === it.nextLevelNum}>
              <span class="ld-dot">{#if m.earned}<Check size={12} />{:else}{m.level}{/if}</span>
              <span class="ld-txt">{m.says}</span>
              {#if m.earnedAt}<span class="ld-date">{m.earnedAt}</span>{/if}
            </li>
          {/each}
        </ol>
        {#if it.level > 0}
          <button type="button" class="sr-btn inline-flex items-center gap-1.5 mt-2" on:click={replayCurrent}>
            <Sparkles size={15} aria-hidden="true" /> Replay celebration
          </button>
        {/if}
      {:else if inspected.kind === "once"}
        {@const it = inspected.item}
        <BadgeMedal badgeId={it.id} kind="once" icon={it.icon} colour={it.colour} locked={!it.done} size={108} />
        <h2 id="insp-title" class="insp-title">{it.name}</h2>
        <p class="insp-sub">{it.says}</p>
        {#if it.done}
          {#if it.when}<span class="when">Earned {it.when}</span>{/if}
          <button type="button" class="sr-btn inline-flex items-center gap-1.5 mt-2" on:click={replayCurrent}>
            <Sparkles size={15} aria-hidden="true" /> Replay celebration
          </button>
        {:else}
          <p class="insp-hint">Not unlocked yet — complete this goal in practice to earn it.</p>
        {/if}
      {:else}
        {@const it = inspected.item}
        <BadgeMedal badgeId={it.badgeId} kind="teacher" icon={it.icon} colour={it.colour} size={108} />
        <h2 id="insp-title" class="insp-title">{it.name}</h2>
        <p class="insp-sub">Awarded by your teacher on {it.when}</p>
        <button type="button" class="sr-btn inline-flex items-center gap-1.5 mt-2" on:click={replayCurrent}>
          <Sparkles size={15} aria-hidden="true" /> Replay celebration
        </button>
      {/if}
    </div>
  </dialog>
{/if}

<style>
  .almost-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 0.75rem; }
  .almost-card { background: var(--sr-raise); border: 1.5px solid var(--sr-hairline); border-radius: 22px; padding: 12px 14px; display: flex; align-items: center; gap: 12px; cursor: pointer; font-family: inherit; transition: border-color 140ms ease, transform 140ms ease; }
  .almost-card:hover { border-color: var(--sr-action); transform: translateY(-1px); }
  .filters { display: inline-flex; align-self: flex-start; gap: 3px; padding: 4px; background: var(--sr-raise); border: 1px solid var(--sr-hairline); border-radius: 999px; }
  .filters .sr-tab { padding: 6px 14px; font-size: 13px; cursor: pointer; }
  .sect { font-family: var(--sr-font-display); font-size: 1.15rem; font-weight: 700; color: var(--sr-ink); margin-bottom: 0.6rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: 0.8rem; }
  .tile { background: var(--sr-raise); border: 1.5px solid var(--sr-hairline); border-radius: 22px; padding: 16px 10px 14px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; cursor: pointer; font-family: inherit; transition: border-color 140ms ease, transform 140ms ease; }
  .tile:hover { border-color: var(--sr-action); transform: translateY(-2px); }
  .t { font-weight: 800; font-size: 14px; color: var(--sr-ink); }
  .d { font-size: 12px; color: var(--sr-muted); line-height: 1.3; }
  .when { font-size: 11px; font-weight: 700; color: var(--sr-action-fg); background: var(--sr-tint); border-radius: 999px; padding: 2px 9px; margin-top: auto; }
  .pips { display: inline-flex; gap: 4px; margin-top: 1px; }
  .pip { width: 7px; height: 7px; border-radius: 999px; background: var(--sr-hairline); }
  .pip.on { background: var(--sr-action); }
  .prog { width: 100%; height: 7px; background: var(--sr-track); border-radius: 999px; overflow: hidden; }
  .prog i { display: block; height: 100%; background: var(--sr-action); border-radius: 999px; }

  .insp-veil { display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(15, 23, 42, 0.52); backdrop-filter: blur(3px); }
  .insp-card { position: relative; width: min(23rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow-y: auto; background: var(--sr-raise); color: var(--sr-ink); border: 1px solid var(--sr-hairline); border-radius: 28px; padding: 24px 22px 22px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; box-shadow: 0 24px 56px -18px rgba(10, 18, 36, 0.5); }
  .insp-x { position: absolute; top: 12px; right: 12px; width: 32px; height: 32px; border-radius: 999px; border: 0; background: var(--sr-track); color: var(--sr-muted); display: grid; place-items: center; cursor: pointer; }
  .insp-x:hover { color: var(--sr-ink); background: var(--sr-tint); }
  .insp-title { font-family: var(--sr-font-display); font-size: 22px; font-weight: 600; margin: 4px 0 0; line-height: 1.2; }
  .insp-sub { font-size: 13.5px; color: var(--sr-muted); margin: 0; }
  .insp-hint { font-size: 12.5px; color: var(--sr-muted); background: var(--sr-track); border-radius: 14px; padding: 10px 12px; margin: 4px 0 0; }
  .ladder { list-style: none; margin: 6px 0 0; padding: 0; width: 100%; display: flex; flex-direction: column; gap: 6px; text-align: left; }
  .ladder li { display: flex; align-items: center; gap: 9px; padding: 7px 10px; border-radius: 14px; background: var(--sr-track); font-size: 13px; color: var(--sr-muted); }
  .ladder li.done { background: var(--sr-mint); color: var(--sr-mint-ink); font-weight: 700; }
  .ladder li.next { background: var(--sr-tint); color: var(--sr-action-fg); font-weight: 700; }
  .ld-dot { width: 22px; height: 22px; border-radius: 999px; display: grid; place-items: center; flex: none; font-size: 11px; font-weight: 800; background: color-mix(in srgb, currentColor 14%, transparent); }
  .ld-txt { flex: 1; line-height: 1.25; }
  .ld-date { font-size: 11px; opacity: 0.8; white-space: nowrap; }
</style>
