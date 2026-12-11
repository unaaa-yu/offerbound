import { and, asc, count, eq, inArray, sql } from "drizzle-orm";

import { ERROR_TYPES } from "@/lib/constants";
import { AppError } from "@/lib/result";
import type { Conn, Db } from "@/server/db/client";
import { errorTags } from "@/server/db/schema";

export const MAX_ERROR_TAGS = 30;
export const MAX_ERROR_TAG_LENGTH = 40;

export type ErrorTag = { id: string; label: string };

const BUILT_IN = new Set(ERROR_TYPES.map((t) => t.label.toLowerCase()));

function cleanLabel(label: string): string {
  const clean = label.trim().replace(/\s+/g, " ");
  if (!clean) throw new AppError("CONFLICT", "A tag needs a name.");
  if (clean.length > MAX_ERROR_TAG_LENGTH) {
    throw new AppError("CONFLICT", `Keep tag names to ${MAX_ERROR_TAG_LENGTH} characters.`);
  }
  if (BUILT_IN.has(clean.toLowerCase())) {
    throw new AppError("CONFLICT", `"${clean}" is already a built-in tag.`);
  }
  return clean;
}

async function assertUnique(db: Conn, userId: string, label: string, exceptId?: string) {
  const [dupe] = await db
    .select({ id: errorTags.id })
    .from(errorTags)
    .where(and(eq(errorTags.userId, userId), sql`lower(${errorTags.label}) = lower(${label})`));
  if (dupe && dupe.id !== exceptId) {
    throw new AppError("CONFLICT", `You already have a tag called "${label}".`);
  }
}

export async function listErrorTags(db: Conn, userId: string): Promise<ErrorTag[]> {
  return db
    .select({ id: errorTags.id, label: errorTags.label })
    .from(errorTags)
    .where(eq(errorTags.userId, userId))
    .orderBy(asc(errorTags.createdAt), asc(errorTags.id));
}

export async function createErrorTag(
  db: Db,
  userId: string,
  input: { label: string },
): Promise<ErrorTag> {
  const label = cleanLabel(input.label);
  return db.transaction(async (tx) => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(errorTags)
      .where(eq(errorTags.userId, userId));
    if (n >= MAX_ERROR_TAGS) {
      throw new AppError("CONFLICT", `You can have up to ${MAX_ERROR_TAGS} custom tags.`);
    }
    await assertUnique(tx, userId, label);
    const [row] = await tx
      .insert(errorTags)
      .values({ userId, label })
      .returning({ id: errorTags.id, label: errorTags.label });
    return row;
  });
}

export async function renameErrorTag(
  db: Db,
  userId: string,
  input: { id: string; label: string },
): Promise<ErrorTag> {
  const label = cleanLabel(input.label);
  await assertOwnedErrorTags(db, userId, [input.id]);
  await assertUnique(db, userId, label, input.id);
  const [row] = await db
    .update(errorTags)
    .set({ label })
    .where(eq(errorTags.id, input.id))
    .returning({ id: errorTags.id, label: errorTags.label });
  return row;
}

/** Deleting a tag removes it from every log through the foreign key; the logs stay. */
export async function deleteErrorTag(db: Db, userId: string, input: { id: string }) {
  await assertOwnedErrorTags(db, userId, [input.id]);
  await db.delete(errorTags).where(eq(errorTags.id, input.id));
}

export async function assertOwnedErrorTags(db: Conn, userId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  const rows = await db
    .select({ id: errorTags.id })
    .from(errorTags)
    .where(and(eq(errorTags.userId, userId), inArray(errorTags.id, unique)));
  if (rows.length !== unique.length) throw new AppError("NOT_FOUND", "Tag not found.");
}
