import type { APIRoute } from "astro";
import { currentUser, json, viewAsState } from "../../../lib/server/api";
import { myPoints } from "../../../lib/server/points";
import { practiceDay } from "../../../lib/practice";

/**
 * GET ?day=YYYY-MM-DD[&classId=...][&summary=1] -> the student's week
 * (points.ts): points, place, streak, grace status, the class leaderboard and
 * goal, last week's recap, and badges not yet shown. { on: false } for anyone
 * points are not on for.
 */
export const GET: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user) return json({ error: "Sign in first." }, 401);
  const preview = !!(await viewAsState(request));
  const summary = url.searchParams.get("summary") === "1";
  const classId = url.searchParams.get("classId");
  return json(await myPoints(user.id, practiceDay(url.searchParams.get("day")), { classId, preview, summary }));
};
