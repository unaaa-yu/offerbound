"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { asLocalDate } from "@/server/domain/dates";
import * as plans from "@/server/services/daily-plan.service";
import { completeTask, uncompleteTask } from "@/server/services/task-completion.service";

import { action } from "./action";

const taskId = z.uuid();
const refresh = () => revalidatePath("/", "layout");

const problemCompletion = z.object({
  outcome: z.enum(OUTCOMES.map((o) => o.value)),
  durationMin: z.number().int().min(1).max(600).nullish(),
  attempts: z.number().int().min(1).max(50).optional(),
  patternTags: z
    .array(z.enum(PATTERNS.map((p) => p.slug) as [string, ...string[]]))
    .max(18)
    .optional(),
  errorTypes: z
    .array(z.enum(ERROR_TYPES.map((e) => e.value)))
    .max(5)
    .optional(),
  customErrorTagIds: z.array(z.uuid()).max(30).optional(),
  notes: z.string().max(2000).nullish(),
});

export const addToTodayAction = action(
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("problem"),
      problemId: z.number().int().positive(),
      listId: z.uuid().nullish(),
    }),
    z.object({
      kind: z.literal("custom"),
      title: z.string().trim().min(1).max(200),
      estMinutes: z.number().int().min(5).max(600).nullish(),
    }),
  ]),
  async (input, user) => {
    const res = await plans.addToToday(db(), user.id, input, await todayFor(user.timezone));
    refresh();
    return { taskId: res.task.id, duplicate: res.duplicate, title: res.task.title };
  },
);

export const completeTaskAction = action(
  z.object({ taskId, problem: problemCompletion.optional() }),
  async (input, user) => {
    const res = await completeTask(db(), user.id, input, await todayFor(user.timezone));
    refresh();
    return res;
  },
);

export const uncompleteTaskAction = action(z.object({ taskId }), async (input, user) => {
  await uncompleteTask(db(), user.id, input, await todayFor(user.timezone));
  refresh();
});

export const skipTaskAction = action(z.object({ taskId }), async (input, user) => {
  await plans.skipTask(db(), user.id, input);
  refresh();
});

export const unskipTaskAction = action(z.object({ taskId }), async (input, user) => {
  await plans.unskipTask(db(), user.id, input);
  refresh();
});

export const deleteTaskAction = action(z.object({ taskId }), async (input, user) => {
  await plans.deleteTask(db(), user.id, input);
  refresh();
});

export const reorderTaskAction = action(
  z.object({ taskId, beforeId: taskId.nullish(), afterId: taskId.nullish() }),
  async (input, user) => plans.reorderTask(db(), user.id, input),
);

export const setAvailableMinutesAction = action(
  z.object({ minutes: z.number().int().min(0).max(1440) }),
  async (input, user) => {
    await plans.setAvailableMinutes(db(), user.id, input, await todayFor(user.timezone));
    refresh();
  },
);

export const moveExtrasToTomorrowAction = action(z.object({}), async (_input, user) => {
  const res = await plans.moveExtrasToTomorrow(db(), user.id, await todayFor(user.timezone));
  refresh();
  return res;
});

export const pullOneMoreAction = action(z.object({}), async (_input, user) => {
  const res = await plans.pullOneMore(db(), user.id, await todayFor(user.timezone));
  refresh();
  return { title: res.task.title };
});

const localDate = z.iso.date().transform(asLocalDate);

export const resolveCarriedAction = action(
  z.discriminatedUnion("action", [
    z.object({ taskId, action: z.literal("keep") }),
    z.object({ taskId, action: z.literal("drop") }),
    z.object({ taskId, action: z.literal("reschedule"), date: localDate }),
  ]),
  async (input, user) => {
    await plans.resolveCarried(db(), user.id, input, await todayFor(user.timezone));
    refresh();
  },
);

export const saveReflectionAction = action(
  z.object({
    date: localDate,
    reflection: z.string().max(4000).nullable(),
    mood: z.number().int().min(1).max(5).nullable(),
  }),
  async (input, user) => {
    await plans.saveReflection(db(), user.id, input, await todayFor(user.timezone));
    refresh();
  },
);
