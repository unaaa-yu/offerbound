import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Conn, Db } from "@/server/db/client";
import {
  dailyPlans,
  errorTags,
  practiceLogs,
  practiceLogTags,
  problems,
  quotaHits,
  taskItems,
  userProblems,
} from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { buildDedupeKey } from "@/server/domain/planner";
import { recomputeProgress, type Outcome } from "@/server/domain/status";
import { quotaMetToday } from "@/server/queries/lists";

import { assertOwnedErrorTags, type ErrorTag } from "./error-tags.service";
import { getOwnedList } from "./list.service";

export type ErrorType =
  "no_idea" | "edge_cases" | "complexity" | "implementation_bug" | "unclear_dp_state";

export type LogSource = "quick" | "daily_task" | "review" | "manual" | "sync";

export type LogInput = {
  problemId: number;
  practicedOn?: LocalDate;
  durationMin?: number | null;
  outcome: Outcome;
  attempts?: number;
  patternTags?: string[];
  errorTypes?: ErrorType[];
  customErrorTagIds?: string[];
  notes?: string | null;
  source: LogSource;
  listId?: string | null;
  taskItemId?: string | null;
};

export type LogPatch = Partial<
  Pick<
    LogInput,
    | "practicedOn"
    | "durationMin"
    | "outcome"
    | "attempts"
    | "patternTags"
    | "errorTypes"
    | "customErrorTagIds"
    | "notes"
  >
> & { logId: string };

type UserProblemRow = typeof userProblems.$inferSelect;

function assertNotFuture(day: LocalDate | undefined, today: LocalDate) {
  if (day && day > today) throw new AppError("CONFLICT", "A practice date can't be in the future.");
}

type Tags = { patternTags: string[]; errorTypes: ErrorType[]; customErrorTagIds: string[] };

async function writeTags(tx: Conn, logId: string, tags: Tags) {
  await tx.delete(practiceLogTags).where(eq(practiceLogTags.logId, logId));
  const rows = [
    ...[...new Set(tags.patternTags)].map((patternSlug) => ({
      logId,
      layer: "pattern" as const,
      patternSlug,
    })),
    ...[...new Set(tags.errorTypes)].map((errorType) => ({
      logId,
      layer: "error" as const,
      errorType,
    })),
    ...[...new Set(tags.customErrorTagIds)].map((errorTagId) => ({
      logId,
      layer: "error" as const,
      errorTagId,
    })),
  ];
  if (rows.length) await tx.insert(practiceLogTags).values(rows);
}

/** Rebuilds a problem's progress from its logs; a status set by hand is kept. */
async function syncProgress(tx: Conn, userId: string, problemId: number): Promise<UserProblemRow> {
  const logs = await tx
    .select({ practicedOn: practiceLogs.practicedOn, outcome: practiceLogs.outcome })
    .from(practiceLogs)
    .where(and(eq(practiceLogs.userId, userId), eq(practiceLogs.problemId, problemId)));
  const progress = recomputeProgress(
    logs.map((l) => ({ practicedOn: l.practicedOn as LocalDate, outcome: l.outcome })),
  );
  await tx.insert(userProblems).values({ userId, problemId }).onConflictDoNothing();
  const [existing] = await tx
    .select()
    .from(userProblems)
    .where(and(eq(userProblems.userId, userId), eq(userProblems.problemId, problemId)))
    .for("update");
  const set = existing.statusOverridden
    ? {
        attemptsCount: progress.attemptsCount,
        lastAttemptOn: progress.lastAttemptOn,
        firstSolvedOn: existing.firstSolvedOn ?? progress.firstSolvedOn,
      }
    : progress;
  const [row] = await tx
    .update(userProblems)
    .set(set)
    .where(and(eq(userProblems.userId, userId), eq(userProblems.problemId, problemId)))
    .returning();
  return row;
}

async function recordQuotaHit(tx: Conn, userId: string, practicedOn: string, today: LocalDate) {
  if (practicedOn !== today || !(await quotaMetToday(tx, userId, today))) return;
  await tx.insert(quotaHits).values({ userId, day: today }).onConflictDoNothing();
}

async function getOwnedLog(db: Conn, userId: string, logId: string) {
  const [log] = await db
    .select()
    .from(practiceLogs)
    .where(and(eq(practiceLogs.id, logId), eq(practiceLogs.userId, userId)));
  if (!log) throw new AppError("NOT_FOUND", "Log not found.");
  return log;
}

/** A problem logged outside Today also ticks off that day's open task for it. */
async function completeLinkedTask(
  tx: Conn,
  userId: string,
  problemId: number,
  practicedOn: string,
  logId: string,
) {
  await tx
    .update(taskItems)
    .set({ status: "done", completedAt: new Date(), writeback: { logId } })
    .where(
      and(
        eq(taskItems.userId, userId),
        eq(taskItems.status, "todo"),
        eq(taskItems.dedupeKey, buildDedupeKey("problem", problemId)),
        inArray(
          taskItems.dailyPlanId,
          tx
            .select({ id: dailyPlans.id })
            .from(dailyPlans)
            .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.planDate, practicedOn))),
        ),
      ),
    );
}

export async function logPractice(db: Conn, userId: string, input: LogInput, today: LocalDate) {
  assertNotFuture(input.practicedOn, today);
  const [problem] = await db
    .select({ id: problems.id, patternSlug: problems.patternSlug })
    .from(problems)
    .where(eq(problems.id, input.problemId));
  if (!problem) throw new AppError("NOT_FOUND", "Problem not found.");
  if (input.listId) await getOwnedList(db, userId, input.listId);
  await assertOwnedErrorTags(db, userId, input.customErrorTagIds ?? []);

  return db.transaction(async (tx) => {
    const [log] = await tx
      .insert(practiceLogs)
      .values({
        userId,
        problemId: problem.id,
        practicedOn: input.practicedOn ?? today,
        durationMin: input.durationMin ?? null,
        outcome: input.outcome,
        attempts: input.attempts ?? 1,
        notes: input.notes?.trim() || null,
        source: input.source,
        listId: input.listId ?? null,
        taskItemId: input.taskItemId ?? null,
      })
      .returning();
    const patternTags = input.patternTags ?? (problem.patternSlug ? [problem.patternSlug] : []);
    await writeTags(tx, log.id, {
      patternTags,
      errorTypes: input.errorTypes ?? [],
      customErrorTagIds: input.customErrorTagIds ?? [],
    });
    const userProblem = await syncProgress(tx, userId, problem.id);
    if (!input.taskItemId)
      await completeLinkedTask(tx, userId, problem.id, log.practicedOn, log.id);
    await recordQuotaHit(tx, userId, log.practicedOn, today);
    // Review scheduling (SM-2) hooks in here from v0.2.
    return { log, userProblem };
  });
}

export async function updateLog(db: Db, userId: string, input: LogPatch, today: LocalDate) {
  assertNotFuture(input.practicedOn, today);
  await assertOwnedErrorTags(db, userId, input.customErrorTagIds ?? []);
  return db.transaction(async (tx) => {
    const current = await getOwnedLog(tx, userId, input.logId);
    const patch = {
      practicedOn: input.practicedOn,
      durationMin: input.durationMin,
      outcome: input.outcome,
      attempts: input.attempts,
      notes: input.notes === undefined ? undefined : input.notes?.trim() || null,
    };
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const [log] = Object.keys(set).length
      ? await tx.update(practiceLogs).set(set).where(eq(practiceLogs.id, current.id)).returning()
      : [current];
    if (input.patternTags || input.errorTypes || input.customErrorTagIds) {
      const existing = (await tagsForLogs(tx, [current.id])).get(current.id)!;
      await writeTags(tx, current.id, {
        patternTags: input.patternTags ?? existing.patternTags,
        errorTypes: input.errorTypes ?? existing.errorTypes,
        customErrorTagIds: input.customErrorTagIds ?? existing.customErrors.map((t) => t.id),
      });
    }
    const userProblem = await syncProgress(tx, userId, current.problemId);
    await recordQuotaHit(tx, userId, log.practicedOn, today);
    return { log, userProblem };
  });
}

export async function deleteLog(db: Conn, userId: string, input: { logId: string }) {
  return db.transaction(async (tx) => {
    const log = await getOwnedLog(tx, userId, input.logId);
    await tx.delete(practiceLogs).where(eq(practiceLogs.id, log.id));
    await tx
      .update(taskItems)
      .set({ status: "todo", completedAt: null, writeback: null })
      .where(
        and(
          eq(taskItems.userId, userId),
          eq(taskItems.status, "done"),
          sql`${taskItems.writeback}->>'logId' = ${log.id}`,
        ),
      );
    const userProblem = await syncProgress(tx, userId, log.problemId);
    return { userProblem };
  });
}

export type LogTags = {
  patternTags: string[];
  errorTypes: ErrorType[];
  customErrors: ErrorTag[];
};

export async function tagsForLogs(db: Conn, logIds: string[]) {
  const byLog = new Map<string, LogTags>();
  for (const id of logIds) byLog.set(id, { patternTags: [], errorTypes: [], customErrors: [] });
  if (!logIds.length) return byLog;
  const rows = await db
    .select({
      logId: practiceLogTags.logId,
      patternSlug: practiceLogTags.patternSlug,
      errorType: practiceLogTags.errorType,
      errorTagId: errorTags.id,
      errorTagLabel: errorTags.label,
    })
    .from(practiceLogTags)
    .leftJoin(errorTags, eq(errorTags.id, practiceLogTags.errorTagId))
    .where(inArray(practiceLogTags.logId, logIds))
    .orderBy(asc(errorTags.createdAt));
  for (const t of rows) {
    const entry = byLog.get(t.logId)!;
    if (t.patternSlug) entry.patternTags.push(t.patternSlug);
    if (t.errorType) entry.errorTypes.push(t.errorType);
    if (t.errorTagId && t.errorTagLabel)
      entry.customErrors.push({ id: t.errorTagId, label: t.errorTagLabel });
  }
  return byLog;
}
