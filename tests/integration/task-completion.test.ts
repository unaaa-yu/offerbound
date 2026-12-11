import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { profiles, userProblems } from "@/server/db/schema";
import { addDays, asLocalDate } from "@/server/domain/dates";
import { listLogs } from "@/server/queries/logs";
import { getDay, getToday } from "@/server/queries/today";
import * as plans from "@/server/services/daily-plan.service";
import * as lists from "@/server/services/list.service";
import * as practice from "@/server/services/practice.service";
import { completeTask, uncompleteTask } from "@/server/services/task-completion.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TUE = asLocalDate("2026-12-08");

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com" },
  ]);
  await lists.createListFromPreset(
    db,
    A,
    { presetKey: "neetcode150", deadline: asLocalDate("2027-02-28") },
    TUE,
  );
});

const status = async (problemId: number) => {
  const [row] = await db
    .select()
    .from(userProblems)
    .where(and(eq(userProblems.userId, A), eq(userProblems.problemId, problemId)));
  return row?.status ?? "not_started";
};

const firstTask = async () => (await getToday(db, A, TUE)).tasks[0];
const rejects = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === code);

describe("task completion", () => {
  it("logs a problem task, updates status, and undoes it", async () => {
    const task = await firstTask();
    await rejects(completeTask(db, A, { taskId: task.id }, TUE), "CONFLICT");

    const res = await completeTask(
      db,
      A,
      { taskId: task.id, problem: { outcome: "with_hint", durationMin: 15 } },
      TUE,
    );
    expect(res.problemStatus).toBe("solved");
    expect(await status(217)).toBe("solved");
    const [log] = (await listLogs(db, A, {})).rows;
    expect(log).toMatchObject({ source: "daily_task", practicedOn: "2026-12-08", durationMin: 15 });
    expect((await getDay(db, A, TUE)).totals.done).toBe(1);

    // Completing again changes nothing.
    await completeTask(db, A, { taskId: task.id, problem: { outcome: "failed" } }, TUE);
    expect((await listLogs(db, A, {})).rows).toHaveLength(1);

    await uncompleteTask(db, A, { taskId: task.id }, TUE);
    expect(await status(217)).toBe("not_started");
    expect((await listLogs(db, A, {})).rows).toHaveLength(0);
    expect((await getDay(db, A, TUE)).tasks[0].status).toBe("todo");
  });

  it("keeps the day's quota steady after solving", async () => {
    const task = await firstTask();
    await completeTask(db, A, { taskId: task.id, problem: { outcome: "solved_alone" } }, TUE);
    await plans.ensureDailyPlan(db, A, TUE);
    expect((await getDay(db, A, TUE)).tasks).toHaveLength(4);
    expect((await getDay(db, A, TUE)).lists[0].quota.todayQuotaPoints).toBe(5);
  });

  it("allows changes today and yesterday only", async () => {
    const task = await firstTask();
    await completeTask(db, A, { taskId: task.id, problem: { outcome: "failed" } }, TUE);
    await uncompleteTask(db, A, { taskId: task.id }, addDays(TUE, 1));
    await completeTask(db, A, { taskId: task.id, problem: { outcome: "failed" } }, addDays(TUE, 1));
    await rejects(uncompleteTask(db, A, { taskId: task.id }, addDays(TUE, 2)), "CONFLICT");
  });

  it("completes custom tasks without writing a log", async () => {
    await getToday(db, A, TUE);
    const { task } = await plans.addToToday(
      db,
      A,
      { kind: "custom", title: "Mock interview" },
      TUE,
    );
    await completeTask(db, A, { taskId: task.id }, TUE);
    expect((await listLogs(db, A, {})).rows).toHaveLength(0);
    await uncompleteTask(db, A, { taskId: task.id }, TUE);
  });

  it("ticks off today's task when the problem is logged elsewhere, and reopens it when the log goes", async () => {
    await getToday(db, A, TUE);
    const { log } = await practice.logPractice(
      db,
      A,
      { problemId: 217, outcome: "solved_alone", source: "quick" },
      TUE,
    );
    const done = (await getDay(db, A, TUE)).tasks.find((t) => t.problem?.id === 217)!;
    expect(done.status).toBe("done");

    await practice.deleteLog(db, A, { logId: log.id });
    expect((await getDay(db, A, TUE)).tasks.find((t) => t.problem?.id === 217)!.status).toBe(
      "todo",
    );
  });

  it("keeps users apart", async () => {
    const task = await firstTask();
    await rejects(
      completeTask(db, B, { taskId: task.id, problem: { outcome: "failed" } }, TUE),
      "NOT_FOUND",
    );
    await rejects(uncompleteTask(db, B, { taskId: task.id }, TUE), "NOT_FOUND");
  });
});
