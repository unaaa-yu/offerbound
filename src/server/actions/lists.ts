"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { PATTERNS } from "@/lib/constants";
import { db } from "@/server/db/client";
import { todayFor } from "@/server/clock";
import { isLocalDate, type LocalDate } from "@/server/domain/dates";
import { searchProblems } from "@/server/queries/lists";
import { recomputeTodayForList } from "@/server/services/daily-plan.service";
import * as lists from "@/server/services/list.service";

import { action } from "./action";

const listId = z.uuid();
const localDate = z
  .string()
  .refine(isLocalDate, "Use YYYY-MM-DD")
  .transform((s) => s as LocalDate);
const difficulty = z.enum(["Easy", "Medium", "Hard"]);
const status = z.enum(["not_started", "attempted", "solved", "mastered"]);

async function recompute(userId: string, timezone: string, listId: string) {
  await recomputeTodayForList(db(), userId, listId, await todayFor(timezone));
}

function touch(id?: string) {
  revalidatePath("/lists");
  if (id) revalidatePath(`/lists/${id}`);
}

export const createListFromPresetAction = action(
  z.object({
    presetKey: z.enum(["neetcode150", "neetcode250"]),
    name: z.string().max(100).optional(),
    deadline: localDate.nullish(),
  }),
  async (input, user) => {
    const res = await lists.createListFromPreset(
      db(),
      user.id,
      input,
      await todayFor(user.timezone),
    );
    await recompute(user.id, user.timezone, res.listId);
    touch();
    return res;
  },
);

export const createManualListAction = action(
  z.object({ name: z.string().trim().min(1).max(100), deadline: localDate.nullish() }),
  async (input, user) => {
    const res = await lists.createManualList(db(), user.id, input, await todayFor(user.timezone));
    await recompute(user.id, user.timezone, res.listId);
    touch();
    return res;
  },
);

export const updateListAction = action(
  z.object({
    listId,
    name: z.string().trim().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    bufferDays: z.number().int().min(0).max(60).nullish(),
    weightMode: z.enum(["by_difficulty", "uniform"]).nullish(),
  }),
  async (input, user) => {
    await lists.updateList(db(), user.id, input);
    await recompute(user.id, user.timezone, input.listId);
    touch(input.listId);
  },
);

export const updateListDeadlineAction = action(
  z.object({ listId, deadline: localDate.nullable() }),
  async (input, user) => {
    await lists.updateListDeadline(db(), user.id, input, await todayFor(user.timezone));
    await recompute(user.id, user.timezone, input.listId);
    touch(input.listId);
  },
);

export const setListArchivedAction = action(
  z.object({ listId, archived: z.boolean() }),
  async (input, user) => {
    await lists.setListArchived(db(), user.id, input);
    await recompute(user.id, user.timezone, input.listId);
    touch(input.listId);
  },
);

export const deleteListAction = action(z.object({ listId }), async (input, user) => {
  await lists.deleteList(db(), user.id, input, await todayFor(user.timezone));
  touch();
});

export const addProblemsToListAction = action(
  z.object({ listId, problemIds: z.array(z.number().int().positive()).min(1).max(500) }),
  async (input, user) => {
    const res = await lists.addProblemsToList(db(), user.id, input);
    touch(input.listId);
    return res;
  },
);

export const removeListItemAction = action(
  z.object({ itemId: z.uuid(), listId }),
  async (input, user) => {
    await lists.removeListItem(db(), user.id, input);
    touch(input.listId);
  },
);

export const reorderListItemAction = action(
  z.object({
    itemId: z.uuid(),
    beforeId: z.uuid().nullish(),
    afterId: z.uuid().nullish(),
    patternSlug: z.enum(PATTERNS.map((p) => p.slug) as [string, ...string[]]).optional(),
  }),
  async (input, user) => lists.reorderListItem(db(), user.id, input),
);

export const setProblemStatusAction = action(
  z.object({ problemId: z.number().int().positive(), status, listId: listId.optional() }),
  async (input, user) => {
    const row = await lists.setProblemStatus(db(), user.id, input, await todayFor(user.timezone));
    touch(input.listId);
    return { status: row.status };
  },
);

export const searchProblemsAction = action(
  z.object({
    q: z.string().max(100),
    listId: listId.optional(),
    difficulty: difficulty.optional(),
  }),
  async (input, user) => searchProblems(db(), user.id, { ...input, limit: 20 }),
);
