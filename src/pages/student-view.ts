import type { APIRoute } from "astro";
import { isAdmin } from "../lib/server/admin";
import { realUser } from "../lib/server/api";
import { adminViewAsStudents, viewAsCookieHeader } from "../lib/server/impersonate";

/**
 * One link to see the site as a student (Blaine, 1 December 2026: "a way I
 * can view from my student's account easily"). Signed in as the owner,
 * /student-view opens the home page as the first student of the first class
 * that has any (the Demo classes); /student-view?student=<id> picks one.
 * The bar under the navbar then switches students or exits. Anyone else
 * gets 404, as /api/admin/view-as does.
 */
export const GET: APIRoute = async ({ request, url }) => {
  const real = await realUser(request);
  if (!real) return new Response(null, { status: 302, headers: { Location: "/login?next=/student-view" } });
  if (!isAdmin(real)) return new Response("Not found", { status: 404 });
  const students = (await adminViewAsStudents(real.id)).flatMap((c) => c.students);
  const wanted = url.searchParams.get("student");
  const pick = students.find((s) => s.id === wanted) ?? students[0];
  if (!pick) return new Response(null, { status: 302, headers: { Location: "/teach" } });
  return new Response(null, {
    status: 302,
    headers: { Location: "/", "Cache-Control": "no-store", "Set-Cookie": viewAsCookieHeader(pick.id, request) },
  });
};
