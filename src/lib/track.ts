/**
 * The steps a visitor takes, counted in Vercel Web Analytics beside its page
 * views: did they write an exercise, meet the limit, sign up, go to checkout.
 * No name, email or account id is ever sent, only which page or choice.
 *
 * Never on a student's page. Layout defines `window.va` only where it also
 * loads the analytics (not for a student account), and without it nothing is
 * sent or even queued.
 */

export type TrackedStep =
  /** The first exercise someone asked for in this browser (the one a page opens with is not asked for). */
  | "first_exercise"
  /** What they chose on the first visit's card. */
  | "welcome"
  /** A New exercise refused: the month's allowance is used up. */
  | "limit_reached"
  | "sign_up"
  | "checkout_started"
  | "checkout_done";

type Send = (event: "event", payload: { name: string; data?: Record<string, string> }) => void;

export function trackStep(name: TrackedStep, data?: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    (window as unknown as { va?: Send }).va?.("event", data ? { name, data } : { name });
  } catch {}
}

/** Counts a step the first time it happens in this browser. */
export function trackOnce(name: TrackedStep, data?: Record<string, string>) {
  if (typeof window === "undefined" || !("va" in window)) return;
  const key = `abc-step-${name}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {
    // No storage to remember it in: better not counted than counted every time.
    return;
  }
  trackStep(name, data);
}

/** The page a step happened on, as its path alone. */
export const herePath = () => (typeof location === "undefined" ? "" : location.pathname.replace(/\/+$/, "") || "/");
