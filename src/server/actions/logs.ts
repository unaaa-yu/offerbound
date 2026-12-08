"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ERROR_TYPES, OUTCOMES, PATTERNS } from "@/lib/constants";
import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { isLocalDate, type LocalDate } from "@/server/domain/dates";
import { listLogs } from "@/server/queries/logs";
import * as practice from "@/server/services/practice.service";

import { action } from "./action";

const localDate = z
  .string()
  .refine(isLocalDate, "Use YYYY-MM-DD")
  .transform((s) => s as LocalDate);
const outcome = z.enum(OUTCOMES.map((o) => o.value));
const errorType = z.enum(ERROR_TYPES.map((e) => e.value));
const pattern = z.enum(PATTERNS.map((p) => p.slug) as [string, ...string[]]);

const fields = {
  practicedOn: localDate.optional(),
  durationMin: z.number().int().min(1).max(600).nullish(),
  outcome,
  attempts: z.number().int().min(1).max(50).optional(),
  patternTags: z.array(pattern).max(18).optional(),
  errorTypes: z.array(errorType).max(5).optional(),
  notes: z.string().max(2000).nullish(),
};

const refresh = () => revalidatePath("/", "layout");

export const logPracticeAction = action(
  z.object({
    ...fields,
    problemId: z.number().int().positive(),
    source: z.enum(["quick", "manual"]),
    listId: z.uuid().nullish(),
  }),
  async (input, user) => {
    const res = await practice.logPractice(db(), user.id, input, await todayFor(user.timezone));
    refresh();
    return { logId: res.log.id, status: res.userProblem.status };
  },
);

export const updateLogAction = action(
  z.object({ ...fields, outcome: outcome.optional(), logId: z.uuid() }),
  async (input, user) => {
    const res = await practice.updateLog(db(), user.id, input, await todayFor(user.timezone));
    refresh();
    return { status: res.userProblem.status };
  },
);

export const deleteLogAction = action(z.object({ logId: z.uuid() }), async (input, user) => {
  const res = await practice.deleteLog(db(), user.id, input);
  refresh();
  return { status: res.userProblem.status };
});

export const listLogsAction = action(
  z.object({
    from: localDate.optional(),
    to: localDate.optional(),
    pattern: pattern.optional(),
    outcome: outcome.optional(),
    errorType: errorType.optional(),
    cursor: z.string().max(500).optional(),
  }),
  async (input, user) => listLogs(db(), user.id, input),
);
