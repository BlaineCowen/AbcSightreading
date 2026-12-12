/**
 * Each game's best on this device (12 December 2026), for its card on /games:
 * "Best: 14 bars". Kept in this browser only, never sent: points and badges
 * have their own rules (points.ts), and a best is just for the player.
 *
 * One entry a game; a higher score replaces it (every score here is "more is
 * better": bars echoed, notes named, a percent right).
 */
export type GameBest = { score: number; label: string; at: number };
const KEY = "sr-game-best";

function readAll(): Record<string, GameBest> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** The best for a game, or null. */
export function readBest(game: string): GameBest | null {
  const b = readAll()[game];
  return b && typeof b.score === "number" && typeof b.label === "string" ? b : null;
}

/** Keeps `score` if it beats the best; true when it is a new best. `label` is how the card says it ("14 bars"). */
export function recordBest(game: string, score: number, label: string): boolean {
  if (!(score > 0)) return false;
  const all = readAll();
  const old = all[game];
  if (old && old.score >= score) return false;
  all[game] = { score, label, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {}
  return true;
}
