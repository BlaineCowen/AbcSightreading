import { auth } from "./auth";
import { isAdmin } from "./admin";
import { resolveViewAs } from "./impersonate";
import { noteSignedIn, requestMemo } from "./plan-cache";

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** The real Better Auth session user, ignoring any admin View-as-Student cookie. */
export async function realUser(request: Request) {
  const session = await requestMemo(`session:${request.headers.get("cookie") ?? ""}`, () =>
    auth.api.getSession({ headers: request.headers })
  );
  noteSignedIn(session?.user?.id);
  return session?.user ?? null;
}

/**
 * The effective signed-in user for this request, or null.
 * When an admin has an active View-as-Student cookie, returns that student so
 * every page and API route renders their exact experience.
 */
export async function currentUser(request: Request) {
  const real = await realUser(request);
  if (!real) return null;
  if (isAdmin(real)) {
    const student = await requestMemo(`viewas:${real.id}:${request.headers.get("cookie") ?? ""}`, () =>
      resolveViewAs(real, request)
    );
    if (student) return student;
  }
  return real;
}

/** Non-null when an admin is currently viewing the site as a student. */
export async function viewAsState(request: Request) {
  const real = await realUser(request);
  if (!real || !isAdmin(real)) return null;
  const student = await requestMemo(`viewas:${real.id}:${request.headers.get("cookie") ?? ""}`, () =>
    resolveViewAs(real, request)
  );
  return student ? { student, adminEmail: real.email } : null;
}

export const notSignedIn = () => json({ error: "Sign in to use saved presets." }, 401);

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
