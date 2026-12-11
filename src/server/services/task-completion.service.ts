import { and, eq, sql } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Db } from "@/server/db/client";
import { practiceLogs, taskItems } from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { canUncomplete } from "@/server/domain/planner";
import type { Outcome } from "@/server/domain/status";

import { getOwnedTask } from "./daily-plan.service";
import { deleteLog, logPractice, type ErrorType } from "./practice.service";

export type ProblemCompletion = {
  outcome: Outcome;
  durationMin?: number | null;
  attempts?: number;
  patternTags?: string[];
  errorTypes?: ErrorType[];
  customErrorTagIds?: string[];
  notes?: string | null;
};

type Writeback = { logId?: string };

function assertWindow(planDate: LocalDate, today: LocalDate) {
  if (!canUncomplete(planDate, today)) {
    throw new AppError("CONFLICT", "Only today's and yesterday's tasks can be changed.");
  }
}

/** Completes a task and writes back to its source; completing twice changes nothing. */
export async function completeTask(
  db: Db,
  userId: string,
  input: { taskId: string; problem?: ProblemCompletion },
  today: LocalDate,
) {
  return db.transaction(async (tx) => {
    const task = await getOwnedTask(tx, userId, input.taskId);
    await tx.execute(sql`select 1 from ${taskItems} where ${taskItems.id} = ${task.id} for update`);
    if (task.status === "done") return { taskId: task.id, problemStatus: null };
    if (task.status !== "todo") throw new AppError("CONFLICT", "This task is no longer open.");
    assertWindow(task.planDate, today);

    let writeback: Writeback = {};
    let problemStatus = null;
    switch (task.kind) {
      case "problem":
      case "review": {
        if (!input.problem)
          throw new AppError("CONFLICT", "Log how it went to complete a problem.");
        const res = await logPractice(
          tx,
          userId,
          {
            ...input.problem,
            problemId: task.problemId!,
            practicedOn: task.planDate,
            source: task.kind === "review" ? "review" : "daily_task",
            taskItemId: task.id,
            listId: task.listId,
          },
          today,
        );
        writeback = { logId: res.log.id };
        problemStatus = res.userProblem.status;
        break;
      }
      case "custom":
        break;
      default:
        throw new AppError("CONFLICT", "This kind of task can't be completed yet.");
    }
    await tx
      .update(taskItems)
      .set({ status: "done", completedAt: new Date(), writeback })
      .where(eq(taskItems.id, task.id));
    return { taskId: task.id, problemStatus };
  });
}

/** Undoes a completion within the window, deleting the log it wrote. */
export async function uncompleteTask(
  db: Db,
  userId: string,
  input: { taskId: string },
  today: LocalDate,
) {
  return db.transaction(async (tx) => {
    const task = await getOwnedTask(tx, userId, input.taskId);
    await tx.execute(sql`select 1 from ${taskItems} where ${taskItems.id} = ${task.id} for update`);
    if (task.status !== "done") throw new AppError("CONFLICT", "This task isn't done.");
    assertWindow(task.planDate, today);
    const logId = (task.writeback as Writeback | null)?.logId;
    if (logId) {
      const [log] = await tx
        .select({ id: practiceLogs.id })
        .from(practiceLogs)
        .where(and(eq(practiceLogs.id, logId), eq(practiceLogs.userId, userId)));
      if (log) await deleteLog(tx, userId, { logId });
    }
    await tx
      .update(taskItems)
      .set({ status: "todo", completedAt: null, writeback: null })
      .where(eq(taskItems.id, task.id));
  });
}
