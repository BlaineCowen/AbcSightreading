/**
 * What the sign-in form says when Better Auth refuses, and the email typo
 * check, kept out of AuthForm.svelte so they can be tested
 * (tests/unit/auth-messages.test.ts).
 */

export type AuthMode = "signin" | "signup" | "forgot" | "student";

/** A refusal the visitor can act on: what went wrong, and a button that fixes it when there is one. */
export type AuthProblem = { text: string; action?: { label: string; mode: AuthMode } };

type AuthError = { code?: string; status?: number; message?: string } | null | undefined;

/**
 * Better Auth's error, in words a teacher at a school computer can act on.
 * Unknown errors keep Better Auth's own message.
 */
export function authProblem(error: AuthError, mode: AuthMode): AuthProblem {
  const code = (error?.code ?? "").toUpperCase();
  const message = error?.message ?? "";
  if (error?.status === 429 || /TOO_MANY|RATE/.test(code)) {
    return { text: "Too many tries for now. Wait a minute, then try again." };
  }
  if (code.startsWith("USER_ALREADY_EXISTS") || /already exists/i.test(message)) {
    return { text: "That email already has an account.", action: { label: "Sign in instead", mode: "signin" } };
  }
  if (code === "INVALID_EMAIL_OR_PASSWORD" || /invalid email or password/i.test(message)) {
    return { text: "That email and password do not match.", action: { label: "Reset your password", mode: "forgot" } };
  }
  if (code === "EMAIL_NOT_VERIFIED") {
    return { text: "Confirm your email first: the link is in the email we sent when you made the account." };
  }
  if (code === "PASSWORD_TOO_SHORT") return { text: "Use at least 8 characters for your password." };
  if (code === "PASSWORD_TOO_LONG") return { text: "That password is too long. Use 128 characters or fewer." };
  if (code === "INVALID_EMAIL") return { text: "Check your email address. It should look like you@school.org." };
  if (message) return { text: message };
  return {
    text:
      mode === "signup" ? "Could not create the account. Try again." : mode === "forgot" ? "Could not send the email. Try again." : "Could not sign in. Try again.",
  };
}

/** Mail domains people mean when they type a near miss (gmial.com, hotmal.com). */
const COMMON_DOMAINS = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "aol.com", "live.com", "msn.com", "comcast.net", "me.com"];

/** Edit distance, with a swap of two neighbours counting as one edit. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/**
 * The address the visitor probably meant, when its domain is one or two
 * letters from a common one ("ann@gmial.com" -> "ann@gmail.com"); null when it
 * already is one, or is not near any (a school's own domain is left alone).
 */
export function emailSuggestion(email: string): string | null {
  const at = email.trim().lastIndexOf("@");
  if (at < 1) return null;
  const local = email.trim().slice(0, at);
  const domain = email.trim().slice(at + 1).toLowerCase();
  if (!domain || COMMON_DOMAINS.includes(domain)) return null;
  let best: string | null = null;
  let bestD = Infinity;
  for (const c of COMMON_DOMAINS) {
    const dd = distance(domain, c);
    if (dd < bestD) [best, bestD] = [c, dd];
  }
  return best && bestD > 0 && bestD <= (best.length > 8 ? 2 : 1) ? `${local}@${best}` : null;
}
