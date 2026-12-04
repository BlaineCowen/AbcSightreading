import type { APIRoute } from "astro";
import { currentUser, json, readJson } from "../../../lib/server/api";
import { prisma } from "../../../lib/server/db";
import { checkSyllablePrefs } from "../../../resources/rhythm-syllables";
import { Prisma } from "../../../generated/prisma/client";

/**
 * The signed-in teacher's own settings.
 *
 * GET                              -> { rhythmSyllables: SyllablePrefs | null }
 * PUT { rhythmSyllables }          -> the same, as saved. null clears both sets.
 *
 * SyllablePrefs is { syllables?, counting? } (rhythm-syllables.ts). Stored in
 * the old shape, one bare set, while a teacher has only Syllables: Production
 * shares this database with dev, so a set saved on dev still reads there.
 */

const notSignedIn = () => json({ error: "Sign in to keep your own syllables." }, 401);

export const GET: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user) return notSignedIn();
  const pref = await prisma.userPreference.findUnique({ where: { userId: user.id } });
  const checked = checkSyllablePrefs(pref?.rhythmSyllables ?? null);
  return json({ rhythmSyllables: checked.ok ? checked.value : null });
};

export const PUT: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user) return notSignedIn();
  const body = ((await readJson(request)) ?? {}) as { rhythmSyllables?: unknown };
  const checked = checkSyllablePrefs(body.rhythmSyllables ?? null);
  if (!checked.ok) return json({ error: checked.error }, 400);
  const value = checked.value;
  const stored = value && !value.counting ? value.syllables! : value;
  // A nullable Json column is cleared with DbNull, not a JS null.
  const data = { rhythmSyllables: (stored as object | null) ?? Prisma.DbNull };
  await prisma.userPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data },
    update: data,
  });
  return json({ rhythmSyllables: value });
};
