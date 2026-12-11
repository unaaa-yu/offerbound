import { and, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Conn, Db } from "@/server/db/client";
import {
  dailyPlans,
  listItems,
  problems,
  profiles,
  taskItems,
  userProblems,
} from "@/server/db/schema";
import { addDays, type LocalDate } from "@/server/domain/dates";
import { comparePositions, keyBetween, keysAfter } from "@/server/domain/ordering";
import {
  buildDedupeKey,
  nextCandidate,
  planDay,
  problemTask,
  GROUP_LABELS,
  type CarryableTask,
  type EstTable,
  type ExistingTask,
  type ListPlanInput,
  type NewTask,
} from "@/server/domain/planner";
import { activeListPlans } from "@/server/queries/lists";

import { getOwnedList } from "./list.service";
import { getEstMinutes } from "./settings";

export type PlanRow = typeof dailyPlans.$inferSelect;
export type TaskRow = typeof taskItems.$inferSelect;

async function lockDay(tx: Conn, userId: string, date: LocalDate) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${userId}:${date}`}))`);
}

/** The plan row for a day, created empty (not generated) when missing. */
async function upsertPlanRow(tx: Conn, userId: string, date: LocalDate): Promise<PlanRow> {
  const [profile] = await tx
    .select({ minutes: profiles.dailyAvailableMinutes })
    .from(profiles)
    .where(eq(profiles.id, userId));
  if (!profile) throw new AppError("NOT_FOUND", "Profile not found.");
  await tx
    .insert(dailyPlans)
    .values({ userId, planDate: date, availableMinutes: profile.minutes })
    .onConflictDoNothing();
  const [plan] = await tx
    .select()
    .from(dailyPlans)
    .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.planDate, date)));
  return plan;
}

const taskWithDifficulty = {
  task: taskItems,
  difficulty: problems.difficulty,
};

async function tasksOf(tx: Conn, planId: string) {
  return tx
    .select(taskWithDifficulty)
    .from(taskItems)
    .leftJoin(problems, eq(problems.id, taskItems.problemId))
    .where(eq(taskItems.dailyPlanId, planId));
}

function lastPosition(tasks: { position: string }[]): string | null {
  return tasks.reduce<string | null>(
    (max, t) => (max === null || comparePositions(t.position, max) > 0 ? t.position : max),
    null,
  );
}

function toInsertRows(userId: string, planId: string, tasks: NewTask[]) {
  return tasks.map((t) => ({ ...t, userId, dailyPlanId: planId }));
}

/** Open tasks already placed on a day after `date`, by dedupe key. */
async function scheduledAfter(tx: Conn, userId: string, date: LocalDate) {
  const rows = await tx
    .select({ key: taskItems.dedupeKey })
    .from(taskItems)
    .innerJoin(dailyPlans, eq(dailyPlans.id, taskItems.dailyPlanId))
    .where(
      and(
        eq(taskItems.userId, userId),
        eq(taskItems.status, "todo"),
        gt(dailyPlans.planDate, date),
      ),
    );
  return new Set(rows.map((r) => r.key));
}

async function listInputs(tx: Conn, userId: string, date: LocalDate): Promise<ListPlanInput[]> {
  const plans = await activeListPlans(tx, userId, date);
  return plans.map((p) => ({
    listId: p.summary.id,
    priority: p.summary.priority,
    quotaPoints: p.summary.quota.todayQuotaPoints,
    weights: p.weights,
    candidates: p.candidates,
  }));
}

/**
 * Generates or tops up a day's plan. Safe to call on every visit: a transaction-scoped advisory
 * lock serializes callers, and (plan, dedupe_key) is unique. Carry-over runs on first generation.
 */
export async function ensureDailyPlan(db: Db, userId: string, date: LocalDate): Promise<PlanRow> {
  return db.transaction(async (tx) => {
    await lockDay(tx, userId, date);
    const plan = await upsertPlanRow(tx, userId, date);
    const firstGen = plan.generatedAt === null;
    const existingRows = await tasksOf(tx, plan.id);

    let previousUnfinished: CarryableTask[] = [];
    let solvedProblemIds = new Set<number>();
    if (firstGen) {
      const [prev] = await tx
        .select({ id: dailyPlans.id })
        .from(dailyPlans)
        .where(and(eq(dailyPlans.userId, userId), lt(dailyPlans.planDate, date)))
        .orderBy(desc(dailyPlans.planDate))
        .limit(1);
      if (prev) {
        const rows = (await tasksOf(tx, prev.id)).filter((r) => r.task.status === "todo");
        previousUnfinished = rows
          .sort((a, b) => comparePositions(a.task.position, b.task.position))
          .map(({ task: t, difficulty }) => ({
            id: t.id,
            kind: t.kind,
            dedupeKey: t.dedupeKey,
            title: t.title,
            subGoal: t.subGoal,
            estMinutes: t.estMinutes,
            groupLabel: t.groupLabel,
            listId: t.listId,
            problemId: t.problemId,
            paperId: t.paperId,
            projectTaskId: t.projectTaskId,
            applicationId: t.applicationId,
            difficulty,
            pinned: t.pinned,
            carryCount: t.carryCount,
            originDate: t.originDate as LocalDate,
          }));
        const ids = previousUnfinished.flatMap((t) => (t.problemId ? [t.problemId] : []));
        if (ids.length) {
          const solved = await tx
            .select({ id: userProblems.problemId })
            .from(userProblems)
            .where(
              and(
                eq(userProblems.userId, userId),
                inArray(userProblems.problemId, ids),
                inArray(userProblems.status, ["solved", "mastered"]),
              ),
            );
          solvedProblemIds = new Set(solved.map((s) => s.id));
        }
      }
    }

    const existing: ExistingTask[] = existingRows.map(({ task: t, difficulty }) => ({
      dedupeKey: t.dedupeKey,
      kind: t.kind,
      listId: t.listId,
      status: t.status,
      difficulty,
    }));
    const { toInsert, toMarkCarried } = planDay({
      date,
      existing,
      previousUnfinished,
      solvedProblemIds,
      lists: await listInputs(tx, userId, date),
      scheduledLater: await scheduledAfter(tx, userId, date),
      estMinutes: await getEstMinutes(tx, userId),
      lastPosition: lastPosition(existingRows.map((r) => r.task)),
    });
    if (toInsert.length) {
      await tx
        .insert(taskItems)
        .values(toInsertRows(userId, plan.id, toInsert))
        .onConflictDoNothing();
    }
    if (!firstGen) return plan;
    if (toMarkCarried.length) {
      await tx
        .update(taskItems)
        .set({ status: "carried" })
        .where(inArray(taskItems.id, toMarkCarried));
    }
    const [generated] = await tx
      .update(dailyPlans)
      .set({ generatedAt: new Date() })
      .where(eq(dailyPlans.id, plan.id))
      .returning();
    return generated;
  });
}

/** After a list's quota inputs change, rebuilds today's untouched new problems from that list. */
export async function recomputeTodayForList(
  db: Db,
  userId: string,
  listId: string,
  today: LocalDate,
) {
  const [plan] = await db
    .select()
    .from(dailyPlans)
    .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.planDate, today)));
  if (!plan?.generatedAt) return;
  await db
    .delete(taskItems)
    .where(
      and(
        eq(taskItems.dailyPlanId, plan.id),
        eq(taskItems.listId, listId),
        eq(taskItems.source, "auto_new"),
        eq(taskItems.status, "todo"),
        eq(taskItems.pinned, false),
        eq(taskItems.carryCount, 0),
      ),
    );
  await ensureDailyPlan(db, userId, today);
}

export async function getOwnedTask(db: Conn, userId: string, taskId: string) {
  const [row] = await db
    .select({ task: taskItems, planDate: dailyPlans.planDate })
    .from(taskItems)
    .innerJoin(dailyPlans, eq(dailyPlans.id, taskItems.dailyPlanId))
    .where(and(eq(taskItems.id, taskId), eq(taskItems.userId, userId)));
  if (!row) throw new AppError("NOT_FOUND", "Task not found.");
  return { ...row.task, planDate: row.planDate as LocalDate };
}

export type AddToTodayInput =
  | { kind: "problem"; problemId: number; listId?: string | null }
  | { kind: "custom"; title: string; estMinutes?: number | null; subGoal?: string | null };

const DEFAULT_CUSTOM_MINUTES = 30;

/** Adds one thing to a day by hand. The same thing twice returns the existing task. */
export async function addToToday(
  db: Db,
  userId: string,
  input: AddToTodayInput,
  date: LocalDate,
): Promise<{ task: TaskRow; duplicate: boolean }> {
  if (input.kind === "problem" && input.listId) await getOwnedList(db, userId, input.listId);
  return db.transaction(async (tx) => {
    await lockDay(tx, userId, date);
    const plan = await upsertPlanRow(tx, userId, date);
    const tasks = await tasksOf(tx, plan.id);
    const position = keysAfter(lastPosition(tasks.map((r) => r.task)), 1)[0];

    let row: Omit<NewTask, "position">;
    if (input.kind === "problem") {
      const [p] = await tx
        .select({ id: problems.id, title: problems.title, difficulty: problems.difficulty })
        .from(problems)
        .where(eq(problems.id, input.problemId));
      if (!p) throw new AppError("NOT_FOUND", "Problem not found.");
      const est = (await getEstMinutes(tx, userId)) as EstTable;
      row = problemTask(
        { problemId: p.id, title: p.title, difficulty: p.difficulty },
        input.listId ?? null,
        date,
        est,
        "manual",
      );
    } else {
      const title = input.title.trim();
      if (!title) throw new AppError("CONFLICT", "A task needs a title.");
      const id = crypto.randomUUID();
      row = {
        kind: "custom",
        dedupeKey: buildDedupeKey("custom", id),
        title,
        subGoal: input.subGoal?.trim() || null,
        estMinutes: input.estMinutes ?? DEFAULT_CUSTOM_MINUTES,
        groupLabel: GROUP_LABELS.other,
        listId: null,
        problemId: null,
        paperId: null,
        projectTaskId: null,
        applicationId: null,
        source: "manual",
        pinned: true,
        carryCount: 0,
        originDate: date,
        carriedFromId: null,
      };
    }
    const dupe = tasks.find((t) => t.task.dedupeKey === row.dedupeKey);
    if (dupe) return { task: dupe.task, duplicate: true };
    const [task] = await tx
      .insert(taskItems)
      .values({ ...row, position, userId, dailyPlanId: plan.id })
      .returning();
    return { task, duplicate: false };
  });
}

export async function skipTask(db: Db, userId: string, input: { taskId: string }) {
  const task = await getOwnedTask(db, userId, input.taskId);
  if (task.status !== "todo") throw new AppError("CONFLICT", "Only open tasks can be skipped.");
  await db.update(taskItems).set({ status: "skipped" }).where(eq(taskItems.id, task.id));
}

export async function unskipTask(db: Db, userId: string, input: { taskId: string }) {
  const task = await getOwnedTask(db, userId, input.taskId);
  if (task.status !== "skipped") throw new AppError("CONFLICT", "This task isn't skipped.");
  await db.update(taskItems).set({ status: "todo" }).where(eq(taskItems.id, task.id));
}

/** Only tasks added by hand can be deleted; planned ones are skipped so they don't come back. */
export async function deleteTask(db: Db, userId: string, input: { taskId: string }) {
  const task = await getOwnedTask(db, userId, input.taskId);
  if (task.source !== "manual") {
    throw new AppError("CONFLICT", "Planned tasks can be skipped, not deleted.");
  }
  if (task.status === "done") throw new AppError("CONFLICT", "Undo the completion first.");
  await db.delete(taskItems).where(eq(taskItems.id, task.id));
}

export async function reorderTask(
  db: Db,
  userId: string,
  input: { taskId: string; beforeId?: string | null; afterId?: string | null },
) {
  return db.transaction(async (tx) => {
    const task = await getOwnedTask(tx, userId, input.taskId);
    const neighbour = async (id: string | null | undefined) => {
      if (!id) return null;
      const n = await getOwnedTask(tx, userId, id);
      if (n.dailyPlanId !== task.dailyPlanId || n.id === task.id) {
        throw new AppError("CONFLICT", "Tasks are not on the same day.");
      }
      return n.position;
    };
    const before = await neighbour(input.beforeId);
    const after = await neighbour(input.afterId);
    if (before !== null && after !== null && comparePositions(before, after) >= 0) {
      throw new AppError("CONFLICT", "The plan changed. Reload and try again.");
    }
    const position = keyBetween(before, after);
    await tx.update(taskItems).set({ position, pinned: true }).where(eq(taskItems.id, task.id));
    return { position };
  });
}

export async function setAvailableMinutes(
  db: Db,
  userId: string,
  input: { minutes: number },
  date: LocalDate,
) {
  return db.transaction(async (tx) => {
    const plan = await upsertPlanRow(tx, userId, date);
    await tx
      .update(dailyPlans)
      .set({ availableMinutes: input.minutes })
      .where(eq(dailyPlans.id, plan.id));
  });
}

const OPEN_OR_DONE = ["todo", "done"] as const;

/** Copies open tasks onto another day's plan as carry-overs and marks the originals carried. */
async function moveTasks(
  tx: Conn,
  userId: string,
  tasks: TaskRow[],
  date: LocalDate,
  change: (t: TaskRow) => Partial<TaskRow>,
) {
  await lockDay(tx, userId, date);
  const target = await upsertPlanRow(tx, userId, date);
  const targetTasks = await tasksOf(tx, target.id);
  const positions = keysAfter(lastPosition(targetTasks.map((r) => r.task)), tasks.length);
  await tx
    .insert(taskItems)
    .values(
      tasks.map((t, n) => ({
        ...t,
        id: undefined,
        dailyPlanId: target.id,
        status: "todo" as const,
        source: "carryover" as const,
        carriedFromId: t.id,
        position: positions[n],
        completedAt: null,
        writeback: null,
        ...change(t),
      })),
    )
    .onConflictDoNothing();
  await tx
    .update(taskItems)
    .set({ status: "carried" })
    .where(
      inArray(
        taskItems.id,
        tasks.map((t) => t.id),
      ),
    );
}

/** Moves the last unpinned planned tasks to tomorrow until today fits in the available time. */
export async function moveExtrasToTomorrow(db: Db, userId: string, today: LocalDate) {
  const tomorrow = addDays(today, 1);
  return db.transaction(async (tx) => {
    await lockDay(tx, userId, today);
    const plan = await upsertPlanRow(tx, userId, today);
    const rows = (await tasksOf(tx, plan.id)).map((r) => r.task);
    let total = rows
      .filter((t) => (OPEN_OR_DONE as readonly string[]).includes(t.status))
      .reduce((s, t) => s + t.estMinutes, 0);
    const movable = rows
      .filter((t) => t.status === "todo" && !t.pinned && t.source !== "manual")
      .sort((a, b) => comparePositions(b.position, a.position));
    const moving: TaskRow[] = [];
    for (const t of movable) {
      if (total <= plan.availableMinutes) break;
      moving.push(t);
      total -= t.estMinutes;
    }
    if (!moving.length) return { moved: 0 };

    await moveTasks(tx, userId, moving, tomorrow, (t) => ({ carryCount: t.carryCount + 1 }));
    return { moved: moving.length };
  });
}

/** Pulls the next unplanned problem from the highest-priority list into the day. */
export async function pullOneMore(db: Db, userId: string, today: LocalDate) {
  const plan = await ensureDailyPlan(db, userId, today);
  const tasks = await tasksOf(db, plan.id);
  const next = nextCandidate(
    await listInputs(db, userId, today),
    new Set([
      ...tasks.flatMap(({ task: t }) => [t.dedupeKey, t.dedupeKey.replace(/^review:/, "problem:")]),
      ...(await scheduledAfter(db, userId, today)),
    ]),
  );
  if (!next)
    throw new AppError("NOT_FOUND", "Every problem in your active lists is planned or done.");
  return addToToday(
    db,
    userId,
    { kind: "problem", problemId: next.candidate.problemId, listId: next.listId },
    today,
  );
}

export const CARRY_PROMPT_AT = 3;

export type CarriedResolution =
  | { taskId: string; action: "keep" }
  | { taskId: string; action: "drop" }
  | { taskId: string; action: "reschedule"; date: LocalDate };

/**
 * Answers the prompt shown for a task carried over too many times. Keep restarts the count;
 * drop skips it and sends a list problem to the back of its list so it isn't planned again soon.
 */
export async function resolveCarried(
  db: Db,
  userId: string,
  input: CarriedResolution,
  today: LocalDate,
) {
  return db.transaction(async (tx) => {
    const { planDate, ...task } = await getOwnedTask(tx, userId, input.taskId);
    if (task.status !== "todo" || planDate !== today) {
      throw new AppError("CONFLICT", "Only today's open tasks can be resolved.");
    }
    if (input.action === "keep") {
      await tx
        .update(taskItems)
        .set({ pinned: true, carryCount: 0 })
        .where(eq(taskItems.id, task.id));
    } else if (input.action === "drop") {
      await tx.update(taskItems).set({ status: "skipped" }).where(eq(taskItems.id, task.id));
      if (task.listId && task.problemId !== null) {
        await moveToListEnd(tx, task.listId, task.problemId);
      }
    } else {
      if (input.date <= today) throw new AppError("CONFLICT", "Pick a day after today.");
      await moveTasks(tx, userId, [task], input.date, () => ({ carryCount: 0, pinned: true }));
    }
  });
}

async function moveToListEnd(tx: Conn, listId: string, problemId: number) {
  const items = await tx
    .select({ problemId: listItems.problemId, position: listItems.position })
    .from(listItems)
    .where(eq(listItems.listId, listId));
  const last = lastPosition(items);
  const own = items.find((i) => i.problemId === problemId);
  if (!own || own.position === last) return;
  await tx
    .update(listItems)
    .set({ position: keysAfter(last, 1)[0] })
    .where(and(eq(listItems.listId, listId), eq(listItems.problemId, problemId)));
}

/** Reflection is kept for today and earlier days, never for the future. */
export async function saveReflection(
  db: Db,
  userId: string,
  input: { date: LocalDate; reflection: string | null; mood: number | null },
  today: LocalDate,
) {
  if (input.date > today) throw new AppError("CONFLICT", "You can't reflect on a future day.");
  return db.transaction(async (tx) => {
    const plan = await upsertPlanRow(tx, userId, input.date);
    await tx
      .update(dailyPlans)
      .set({ reflection: input.reflection?.trim() || null, mood: input.mood })
      .where(eq(dailyPlans.id, plan.id));
  });
}
