import type { APIRoute } from "astro";
import { prisma } from "../../../lib/server/db";
import { isAdmin } from "../../../lib/server/admin";
import { json, readJson, realUser } from "../../../lib/server/api";
import { adminViewAsStudents, resolveViewAs, viewAsCookieHeader } from "../../../lib/server/impersonate";

/**
 * Admin-only "View as student" switch:
 * - GET  -> { active: { id, name, username } | null, classes: [...] }
 * - POST -> { studentId: string | null } sets or clears the signed `sr_view_as` cookie.
 * Non-admins get 404 (matches /admin).
 */
export const GET: APIRoute = async ({ request }) => {
  const real = await realUser(request);
  if (!isAdmin(real)) return new Response("Not found", { status: 404 });
  const [active, classes] = await Promise.all([
    resolveViewAs(real, request),
    adminViewAsStudents(real!.id),
  ]);
  return json({
    active: active ? { id: active.id, name: active.name, username: active.username } : null,
    classes,
  });
};

export const POST: APIRoute = async ({ request }) => {
  const real = await realUser(request);
  if (!isAdmin(real)) return new Response("Not found", { status: 404 });
  const body = ((await readJson(request)) ?? {}) as { studentId?: unknown };
  const studentId = typeof body.studentId === "string" && body.studentId.trim() ? body.studentId.trim() : null;

  if (!studentId) {
    return new Response(JSON.stringify({ ok: true, active: null }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": viewAsCookieHeader(null, request),
      },
    });
  }

  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      username: true,
      accountType: true,
      enrollments: { where: { class: { userId: real!.id } }, select: { id: true }, take: 1 },
    },
  });
  if (!student || student.enrollments.length === 0) {
    return json({ error: "That student was not found in your classes." }, 404);
  }

  return new Response(
    JSON.stringify({ ok: true, active: { id: student.id, name: student.name, username: student.username } }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": viewAsCookieHeader(student.id, request),
      },
    }
  );
};
