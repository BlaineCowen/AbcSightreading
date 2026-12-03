import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { serverEnv } from "./env";
import { isAdmin } from "./admin";

/**
 * Admin-only "View as student" impersonation cookie.
 *
 * Security model:
 * - Cookie `sr_view_as` stores `<studentId>.<hmac>`, signed with BETTER_AUTH_SECRET.
 * - Even with a valid cookie, impersonation ONLY activates when the real Better
 *   Auth session belongs to an admin (`isAdmin(realUser)`). Signing out or
 *   using any non-admin account completely ignores the cookie.
 * - Target must exist in the database and be a student (accountType "student"
 *   or enrolled in one of the admin's classes).
 */
export const VIEW_AS_COOKIE = "sr_view_as";

function secret(): string {
  const s = serverEnv("BETTER_AUTH_SECRET");
  if (s) return s;
  if (import.meta.env.DEV) return "dev-secret";
  throw new Error("BETTER_AUTH_SECRET is not set");
}

export function signViewAs(studentId: string): string {
  const mac = createHmac("sha256", secret()).update(`view-as:${studentId}`).digest("base64url");
  return `${studentId}.${mac}`;
}

export function verifyViewAs(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 200) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = raw.slice(0, dot);
  const mac = raw.slice(dot + 1);
  if (!id || !mac || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const expected = createHmac("sha256", secret()).update(`view-as:${id}`).digest("base64url");
  const a = Buffer.from(expected);
  const b = Buffer.from(mac);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}

export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

export function viewAsCookieHeader(studentId: string | null, request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  if (!studentId) {
    return `${VIEW_AS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  const value = encodeURIComponent(signViewAs(studentId));
  return `${VIEW_AS_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 12}${secure}`;
}

export type ImpersonatedUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  username: string | null;
  accountType: string;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Resolve the impersonated student user if `real` is an admin and the request
 * carries a valid `sr_view_as` cookie pointing to an eligible student.
 */
export async function resolveViewAs(
  real: { id: string; email: string } | null | undefined,
  request: Request
): Promise<ImpersonatedUser | null> {
  if (!real || !isAdmin(real)) return null;
  const raw = readCookie(request.headers.get("cookie"), VIEW_AS_COOKIE);
  const studentId = verifyViewAs(raw);
  if (!studentId || studentId === real.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true, name: true, email: true, emailVerified: true, image: true,
      username: true, accountType: true, createdAt: true, updatedAt: true,
      enrollments: { where: { class: { userId: real.id } }, select: { id: true }, take: 1 },
    },
  });
  // Only students in the admin's own classes (the Demo classes): viewing as
  // one acts as them, so practising there writes to their account, and a
  // real student in someone else's class must never be written to.
  if (!user || user.enrollments.length === 0) return null;
  const { enrollments: _e, ...rest } = user;
  return rest;
}

/** Students in the admin's classes, grouped by class, for the switcher dropdown. */
export async function adminViewAsStudents(adminId: string) {
  const classes = await prisma.class.findMany({
    where: { userId: adminId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      enrollments: {
        select: {
          student: { select: { id: true, name: true, username: true, accountType: true } },
        },
      },
    },
  });
  return classes.map((c) => ({
    classId: c.id,
    className: c.name,
    students: c.enrollments
      .map((e) => e.student)
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}
