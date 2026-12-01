<script lang="ts">
  import Eye from "lucide-svelte/icons/eye";
  import X from "lucide-svelte/icons/x";
  import ArrowLeftRight from "lucide-svelte/icons/arrow-left-right";

  /**
   * Floating admin bar shown only while an admin is testing the site as an
   * individual student (src/lib/server/impersonate.ts). Lets the admin jump
   * between students in one click or return to their own account.
   */
  export let studentId: string;
  export let studentName: string;

  type Group = { classId: string; className: string; students: { id: string; name: string; username: string | null }[] };
  let open = false;
  let loading = false;
  let busy = false;
  let groups: Group[] | null = null;
  let query = "";

  async function togglePicker() {
    open = !open;
    if (open && !groups) {
      loading = true;
      try {
        const res = await fetch("/api/admin/view-as");
        if (res.ok) {
          const data = await res.json();
          groups = data.classes ?? [];
        }
      } catch {}
      loading = false;
    }
  }

  async function switchTo(id: string | null) {
    busy = true;
    try {
      const res = await fetch("/api/admin/view-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: id }),
      });
      if (res.ok) {
        if (id) location.reload();
        else location.href = "/teach";
      }
    } finally {
      busy = false;
    }
  }

  $: q = query.trim().toLowerCase();
  $: filtered = (groups ?? [])
    .map((g) => ({
      ...g,
      students: q ? g.students.filter((s) => s.name.toLowerCase().includes(q) || (s.username ?? "").toLowerCase().includes(q)) : g.students,
    }))
    .filter((g) => g.students.length > 0);
</script>

<div class="va-wrap print:hidden" role="region" aria-label="Admin student view">
  <div class="va-bar">
    <span class="va-who">
      <Eye size={14} aria-hidden="true" />
      <span>Viewing as <b>{studentName}</b></span>
    </span>
    <div class="va-btns">
      <button type="button" class="va-btn" disabled={busy} on:click={togglePicker} aria-expanded={open}>
        <ArrowLeftRight size={13} aria-hidden="true" /> Switch
      </button>
      <button type="button" class="va-exit" disabled={busy} on:click={() => switchTo(null)}>
        <X size={13} aria-hidden="true" /> Exit
      </button>
    </div>
  </div>

  {#if open}
    <div class="va-menu">
      <input
        class="va-search"
        type="search"
        placeholder="Find a student…"
        aria-label="Find a student"
        bind:value={query}
      />
      {#if loading}
        <p class="va-empty">Loading classes…</p>
      {:else if !filtered.length}
        <p class="va-empty">No matching students.</p>
      {:else}
        <div class="va-list">
          {#each filtered as g (g.classId)}
            <div class="va-group">{g.className}</div>
            {#each g.students as s (s.id)}
              <button
                type="button"
                class="va-item"
                class:cur={s.id === studentId}
                disabled={busy || s.id === studentId}
                on:click={() => switchTo(s.id)}
              >
                <span class="truncate">{s.name}</span>
                {#if s.id === studentId}<span class="va-tag">Active</span>{/if}
              </button>
            {/each}
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .va-wrap {
    position: fixed;
    top: 4.35rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 65;
    width: min(28rem, calc(100vw - 1.5rem));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    pointer-events: none;
  }
  .va-bar {
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 8px 6px 12px;
    border-radius: 999px;
    background: var(--sr-bar);
    color: var(--sr-bar-ink);
    border: 1.5px solid color-mix(in srgb, var(--sr-bar-accent) 65%, transparent);
    box-shadow: 0 12px 28px -12px rgba(10, 18, 36, 0.55);
    font-size: 12.5px;
    max-width: 100%;
  }
  .va-who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .va-who :global(svg) { color: var(--sr-bar-accent); flex: none; }
  .va-who b { color: var(--sr-bar-accent); font-weight: 800; }
  .va-btns {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .va-btn, .va-exit {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 0;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11.5px;
    font-weight: 800;
    cursor: pointer;
    font-family: inherit;
  }
  .va-btn { background: var(--sr-bar-btn); color: var(--sr-bar-ink); }
  .va-btn:hover:not(:disabled) { background: var(--sr-bar-btn-hi); }
  .va-exit { background: var(--sr-bar-accent); color: #15213a; }
  .va-exit:hover:not(:disabled) { filter: brightness(0.95); }

  .va-menu {
    pointer-events: auto;
    width: min(20rem, 100%);
    background: var(--sr-raise);
    color: var(--sr-ink);
    border: 1px solid var(--sr-hairline);
    border-radius: 18px;
    padding: 10px;
    box-shadow: 0 20px 44px -16px rgba(15, 23, 42, 0.4);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .va-search {
    width: 100%;
    border: 1px solid var(--sr-hairline);
    border-radius: 999px;
    padding: 6px 12px;
    background: var(--sr-track);
    color: var(--sr-ink);
    font-size: 13px;
    font-weight: 700;
  }
  .va-list {
    max-height: 15rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .va-group {
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sr-muted);
    padding: 6px 8px 2px;
  }
  .va-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border: 0;
    background: transparent;
    color: var(--sr-ink);
    text-align: left;
    padding: 6px 10px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
  }
  .va-item:hover:not(:disabled) { background: var(--sr-track); }
  .va-item.cur { background: var(--sr-tint); color: var(--sr-action-fg); cursor: default; }
  .va-tag { font-size: 10.5px; font-weight: 800; }
  .va-empty { font-size: 12.5px; color: var(--sr-muted); text-align: center; padding: 8px 0; margin: 0; }
</style>
