/**
 * The public pages search engines should know about, for the sitemap. Pages
 * that are accounts, tools or dev scratchpads are left out here and marked
 * noindex on the page (Layout's `noindex`).
 */
import { TRACKS } from "./curriculum/tracks";

export const PUBLIC_PAGES = [
  "/",
  "/choral-sightreading",
  "/sightreading",
  "/piano-sightreading",
  "/ensemble-sightreading",
  "/how-to-use",
  "/uil-sight-reading",
  "/worksheets",
  "/tpt",
  "/pricing",
  "/founders",
  "/why-abc-sight-reading",
  "/tuner",
  "/challenge",
  "/games",
  "/games/rhythm",
  "/games/catch-the-tune",
  "/games/echo",
  "/games/two-hands",
  "/games/solfege",
  "/games/intervals",
  "/games/note-rain",
  "/games/tempo-climb",
  "/curriculum",
  "/privacy",
  "/terms",
  ...TRACKS.map((t) => `/curriculum/${t.id}`),
];

import { EDUCATOR_ON_SALE } from "./plan";

/** The plans as the pricing page and structured data state them. Keep in step with src/lib/plan.ts. */
const ALL_OFFERS = [
  { name: "Free", price: "0", description: "10 exercises a month without an account, 50 with a free account" },
  { name: "Pro", price: "20.00", description: "Unlimited exercises, singing and MIDI grading, live rooms, hosted games, your own music, play-along videos and abcTuner, for a year" },
  { name: "Educator", price: "99", description: "Everything in Pro, plus classes, assignments, practice time and 100 student accounts, for a year" },
];

/** What can be bought now - search engines are not told of a plan that isn't on sale. */
export const PLAN_OFFERS = ALL_OFFERS.filter((o) => o.name !== "Educator" || EDUCATOR_ON_SALE);
