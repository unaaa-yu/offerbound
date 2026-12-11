import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Conn, Db } from "@/server/db/client";
import {
  dailyPlans,
  listItems,
  presetListItems,
  presetLists,
  problemLists,
  problems,
  taskItems,
  userProblems,
} from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { keyBetween, keysAfter } from "@/server/domain/ordering";
import { isDone, type ProblemStatus } from "@/server/domain/quota";

import { getPlanSettings, weightsFor, type PlanSettings } from "./settings";

type ListRow = typeof problemLists.$inferSelect;

export const FALLBACK_PATTERN = "arrays-hashing";
const C = sql.raw(`COLLATE "C"`);

export async function getOwnedList(db: Conn, userId: string, listId: string): Promise<ListRow> {
  const [list] = await db
    .select()
    .from(problemLists)
    .where(and(eq(problemLists.id, listId), eq(problemLists.userId, userId)));
  if (!list) throw new AppError("NOT_FOUND", "List not found.");
  return list;
}

async function donePoints(db: Conn, userId: string, list: ListRow, settings: PlanSettings) {
  const weights = weightsFor(list.weightMode ?? settings.weightMode, settings);
  const rows = await db
    .select({ difficulty: problems.difficulty, status: userProblems.status })
    .from(listItems)
    .innerJoin(problems, eq(problems.id, listItems.problemId))
    .leftJoin(
      userProblems,
      and(eq(userProblems.problemId, listItems.problemId), eq(userProblems.userId, userId)),
    )
    .where(eq(listItems.listId, list.id));
  return rows.reduce(
    (sum, r) =>
      sum + (isDone((r.status ?? "not_started") as ProblemStatus) ? weights[r.difficulty] : 0),
    0,
  );
}

async function lastPosition(db: Conn, listId: string): Promise<string | null> {
  const [row] = await db
    .select({ position: listItems.position })
    .from(listItems)
    .where(eq(listItems.listId, listId))
    .orderBy(desc(sql`${listItems.position} ${C}`))
    .limit(1);
  return row?.position ?? null;
}

async function nextPriority(db: Conn, userId: string): Promise<number> {
  const [row] = await db
    .select({ max: sql<number | null>`max(${problemLists.priority})` })
    .from(problemLists)
    .where(eq(problemLists.userId, userId));
  return (row?.max ?? -1) + 1;
}

async function resetAnchor(db: Conn, userId: string, list: ListRow, today: LocalDate) {
  const settings = await getPlanSettings(db, userId);
  const anchorDonePoints = await donePoints(db, userId, list, settings);
  await db
    .update(problemLists)
    .set({ anchorDate: today, anchorDonePoints })
    .where(eq(problemLists.id, list.id));
}

export async function createListFromPreset(
  db: Db,
  userId: string,
  input: { presetKey: string; name?: string; deadline?: LocalDate | null },
  today: LocalDate,
) {
  return db.transaction(async (tx) => {
    const [preset] = await tx
      .select()
      .from(presetLists)
      .where(eq(presetLists.key, input.presetKey));
    if (!preset) throw new AppError("NOT_FOUND", "Preset not found.");
    const settings = await getPlanSettings(tx, userId);

    const items = await tx
      .select({
        problemId: presetListItems.problemId,
        patternSlug: presetListItems.patternSlug,
        isPremium: problems.isPremium,
      })
      .from(presetListItems)
      .innerJoin(problems, eq(problems.id, presetListItems.problemId))
      .where(eq(presetListItems.presetKey, preset.key))
      .orderBy(asc(presetListItems.sortOrder));
    const kept = settings.hidePremium ? items.filter((i) => !i.isPremium) : items;

    const [list] = await tx
      .insert(problemLists)
      .values({
        userId,
        name: input.name?.trim() || preset.name,
        source: "preset",
        presetKey: preset.key,
        deadline: input.deadline ?? null,
        priority: await nextPriority(tx, userId),
        anchorDate: today,
      })
      .returning();

    const keys = keysAfter(null, kept.length);
    if (kept.length) {
      await tx.insert(listItems).values(
        kept.map((i, idx) => ({
          listId: list.id,
          userId,
          problemId: i.problemId,
          patternSlug: i.patternSlug,
          position: keys[idx],
          origin: "preset" as const,
        })),
      );
    }
    await resetAnchor(tx, userId, list, today);
    return { listId: list.id, itemCount: kept.length, hiddenPremium: items.length - kept.length };
  });
}

export async function createManualList(
  db: Db,
  userId: string,
  input: { name: string; deadline?: LocalDate | null },
  today: LocalDate,
) {
  const [list] = await db
    .insert(problemLists)
    .values({
      userId,
      name: input.name.trim(),
      source: "manual",
      deadline: input.deadline ?? null,
      priority: await nextPriority(db, userId),
      anchorDate: today,
    })
    .returning({ id: problemLists.id });
  return { listId: list.id };
}

export async function updateList(
  db: Db,
  userId: string,
  input: {
    listId: string;
    name?: string;
    isActive?: boolean;
    priority?: number;
    bufferDays?: number | null;
    weightMode?: "by_difficulty" | "uniform" | null;
  },
) {
  const { listId, ...patch } = input;
  await getOwnedList(db, userId, listId);
  const set = Object.fromEntries(
    Object.entries({ ...patch, name: patch.name?.trim() }).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(set).length === 0) return;
  await db.update(problemLists).set(set).where(eq(problemLists.id, listId));
}

export async function updateListDeadline(
  db: Db,
  userId: string,
  input: { listId: string; deadline: LocalDate | null },
  today: LocalDate,
) {
  return db.transaction(async (tx) => {
    const list = await getOwnedList(tx, userId, input.listId);
    await tx
      .update(problemLists)
      .set({ deadline: input.deadline })
      .where(eq(problemLists.id, list.id));
    await resetAnchor(tx, userId, list, today);
  });
}

export async function setListArchived(
  db: Db,
  userId: string,
  input: { listId: string; archived: boolean },
) {
  await getOwnedList(db, userId, input.listId);
  await db
    .update(problemLists)
    .set(
      input.archived
        ? { archivedAt: new Date(), isActive: false }
        : { archivedAt: null, isActive: true },
    )
    .where(eq(problemLists.id, input.listId));
}

/** Today's untouched new problems leave with the list; done, moved or carried tasks stay. */
export async function deleteList(
  db: Db,
  userId: string,
  input: { listId: string },
  today: LocalDate,
) {
  await getOwnedList(db, userId, input.listId);
  await db.transaction(async (tx) => {
    await tx.delete(taskItems).where(
      and(
        eq(taskItems.listId, input.listId),
        eq(taskItems.source, "auto_new"),
        eq(taskItems.status, "todo"),
        eq(taskItems.pinned, false),
        eq(taskItems.carryCount, 0),
        inArray(
          taskItems.dailyPlanId,
          tx
            .select({ id: dailyPlans.id })
            .from(dailyPlans)
            .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.planDate, today))),
        ),
      ),
    );
    await tx.delete(problemLists).where(eq(problemLists.id, input.listId));
  });
}

export async function addProblemsToList(
  db: Db,
  userId: string,
  input: { listId: string; problemIds: number[] },
) {
  return db.transaction(async (tx) => {
    const list = await getOwnedList(tx, userId, input.listId);
    const wanted = [...new Set(input.problemIds)];
    const found = await tx
      .select({ id: problems.id, patternSlug: problems.patternSlug })
      .from(problems)
      .where(inArray(problems.id, wanted));
    if (found.length !== wanted.length) throw new AppError("NOT_FOUND", "Problem not found.");

    const existing = new Set(
      (
        await tx
          .select({ problemId: listItems.problemId })
          .from(listItems)
          .where(and(eq(listItems.listId, list.id), inArray(listItems.problemId, wanted)))
      ).map((r) => r.problemId),
    );
    const byId = new Map(found.map((p) => [p.id, p]));
    const toAdd = wanted.filter((id) => !existing.has(id));
    const keys = keysAfter(await lastPosition(tx, list.id), toAdd.length);
    if (toAdd.length) {
      await tx.insert(listItems).values(
        toAdd.map((id, i) => ({
          listId: list.id,
          userId,
          problemId: id,
          patternSlug: byId.get(id)!.patternSlug ?? FALLBACK_PATTERN,
          position: keys[i],
          origin: "user" as const,
        })),
      );
    }
    return { added: toAdd.length, skippedDuplicates: wanted.length - toAdd.length };
  });
}

async function getOwnedItem(db: Conn, userId: string, itemId: string) {
  const [item] = await db
    .select()
    .from(listItems)
    .where(and(eq(listItems.id, itemId), eq(listItems.userId, userId)));
  if (!item) throw new AppError("NOT_FOUND", "Item not found.");
  return item;
}

export async function removeListItem(db: Db, userId: string, input: { itemId: string }) {
  await getOwnedItem(db, userId, input.itemId);
  await db.delete(listItems).where(eq(listItems.id, input.itemId));
}

/** Moves an item between two neighbours; `patternSlug` set when it was dropped into another group. */
export async function reorderListItem(
  db: Db,
  userId: string,
  input: {
    itemId: string;
    beforeId?: string | null;
    afterId?: string | null;
    patternSlug?: string;
  },
) {
  return db.transaction(async (tx) => {
    const item = await getOwnedItem(tx, userId, input.itemId);
    const neighbour = async (id: string | null | undefined) => {
      if (!id) return null;
      const n = await getOwnedItem(tx, userId, id);
      if (n.listId !== item.listId || n.id === item.id) {
        throw new AppError("CONFLICT", "Items are not in the same list.");
      }
      return n.position;
    };
    const before = await neighbour(input.beforeId);
    const after = await neighbour(input.afterId);
    if (before !== null && after !== null && before >= after) {
      throw new AppError("CONFLICT", "The list changed. Reload and try again.");
    }
    const position = keyBetween(before, after);
    await tx
      .update(listItems)
      .set({ position, ...(input.patternSlug ? { patternSlug: input.patternSlug } : {}) })
      .where(eq(listItems.id, item.id));
    return { position };
  });
}

export async function setProblemStatus(
  db: Db,
  userId: string,
  input: { problemId: number; status: ProblemStatus },
  today: LocalDate,
) {
  const [problem] = await db
    .select({ id: problems.id })
    .from(problems)
    .where(eq(problems.id, input.problemId));
  if (!problem) throw new AppError("NOT_FOUND", "Problem not found.");
  const solvedOn = isDone(input.status) ? today : null;
  const [row] = await db
    .insert(userProblems)
    .values({
      userId,
      problemId: input.problemId,
      status: input.status,
      statusOverridden: true,
      firstSolvedOn: solvedOn,
    })
    .onConflictDoUpdate({
      target: [userProblems.userId, userProblems.problemId],
      set: {
        status: input.status,
        statusOverridden: true,
        firstSolvedOn: sql`coalesce(${userProblems.firstSolvedOn}, ${solvedOn}::date)`,
      },
    })
    .returning();
  return row;
}

export const activeListsFilter = (userId: string) =>
  and(eq(problemLists.userId, userId), isNull(problemLists.archivedAt));
