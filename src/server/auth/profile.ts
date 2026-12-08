import { eq } from "drizzle-orm";

import { isValidTimeZone } from "@/server/domain/dates";
import type { Db } from "@/server/db/client";
import { profiles } from "@/server/db/schema";

export const TZ_COOKIE = "tz";

export function timezoneFromCookie(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const tz = decodeURIComponent(value);
  return isValidTimeZone(tz) ? tz : undefined;
}

/** Creates the profile on first sign-in; never overwrites an existing one's settings. */
export async function ensureProfile(
  db: Db,
  input: { id: string; email: string; displayName?: string | null; timezone?: string },
) {
  await db
    .insert(profiles)
    .values({
      id: input.id,
      email: input.email.toLowerCase(),
      displayName: input.displayName ?? null,
      ...(input.timezone ? { timezone: input.timezone } : {}),
    })
    .onConflictDoNothing({ target: profiles.id });
  const [row] = await db.select().from(profiles).where(eq(profiles.id, input.id));
  return row;
}
