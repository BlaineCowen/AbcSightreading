import { apiGet } from "./api-get";
import { get, writable } from "svelte/store";
import { signedInUser } from "./auth-client";
import { noteExercise } from "./practice-tracker";
import { herePath, trackOnce, trackStep } from "./track";
import { anonymousUsage, generationAllowance, recordAnonymousGeneration, type Tier } from "./plan";

/**
 * The page's side of the monthly exercise allowance (rules in plan.ts).
 * Signed out, it counts in this browser; signed in, the server counts. Either
 * way a failure to count lets the exercise through - a network blip should
 * never stand between a choir and its next exercise.
 */

export type UsageState = { tier: Tier; limit: number | null; remaining: number | null; blocked: boolean };

export const usage = writable<UsageState | null>(null);

const browserStorage = () => (typeof localStorage === "undefined" ? null : localStorage);

/**
 * Asks before generating: true to go ahead, false when the month is used up.
 * Counts nothing - see countGeneration. An exercise that cannot be written
 * does not use up one of the month's.
 */
export async function mayGenerate(): Promise<boolean> {
  const user = await signedInUser();
  if (!user) {
    const storage = browserStorage();
    if (!storage) return true;
    const a = generationAllowance("anonymous", anonymousUsage(storage));
    if (!a.allowed) refuse({ tier: "anonymous", limit: a.limit, remaining: 0, blocked: true });
    return a.allowed;
  }
  // Pro, Educator and their students have no limit: once the page knows that
  // (GenerationLimit loads it as the page opens, and every count returns it),
  // there is nothing to ask the server before each Generate. The count after
  // it still goes to the server.
  const known = get(usage);
  if (known && known.tier !== "anonymous" && known.limit === null) return true;
  try {
    const res = await apiGet("/api/usage");
    if (!res.ok) return true;
    const body = await res.json();
    if (!body.allowed) refuse({ tier: body.plan, limit: body.limit, remaining: 0, blocked: true });
    return !!body.allowed;
  } catch {
    return true;
  }
}

/**
 * Counts one exercise, once it is on the page. Two tabs can each pass
 * mayGenerate on the month's last exercise and both get it; the server's
 * conditional increment keeps the count itself from going over.
 *
 * `asked` is false for one a page writes by itself as it opens (Piano,
 * Ensemble): it counts the same, but is not someone's first exercise.
 */
export async function countGeneration(asked = true): Promise<void> {
  noteExercise();
  if (asked) trackOnce("first_exercise", { page: herePath() });
  const user = await signedInUser();
  if (!user) {
    const storage = browserStorage();
    if (!storage) return;
    const a = generationAllowance("anonymous", recordAnonymousGeneration(storage));
    usage.set({ tier: "anonymous", limit: a.limit, remaining: a.remaining, blocked: false });
    return;
  }
  try {
    const res = await fetch("/api/usage", { method: "POST" });
    if (!res.ok) return;
    const body = await res.json();
    usage.set({ tier: body.plan, limit: body.limit, remaining: body.remaining, blocked: false });
  } catch {}
}

/**
 * A Generate refused for the month. The notice sits at the top of the page, so
 * whoever pressed Generate from the playback bar, scrolled down at the score,
 * saw nothing happen; GenerationLimit brings it into view on this event.
 */
function refuse(state: UsageState) {
  usage.set(state);
  trackStep("limit_reached", { tier: state.tier, page: herePath() });
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("sr-limit-reached"));
}

/** Clears the "used up" notice, as when the reader closes it. */
export const dismissLimit = () => usage.update((u) => (u ? { ...u, blocked: false } : u));

/**
 * Loads the month's count when a page opens, so it shows before the first
 * exercise: from this browser signed out, from the server signed in. Quiet on
 * failure - the count then appears after the next Generate.
 */
export async function loadUsage() {
  const user = await signedInUser();
  if (!user) {
    const storage = browserStorage();
    if (!storage) return;
    const a = generationAllowance("anonymous", anonymousUsage(storage));
    usage.set({ tier: "anonymous", limit: a.limit, remaining: a.remaining, blocked: false });
    return;
  }
  try {
    const res = await apiGet("/api/usage");
    if (!res.ok) return;
    const body = await res.json();
    usage.set({ tier: body.plan, limit: body.limit, remaining: body.remaining, blocked: false });
  } catch {}
}
