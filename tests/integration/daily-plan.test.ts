import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { dailyPlans, profiles, taskItems } from "@/server/db/schema";
import { addDays, asLocalDate, type LocalDate } from "@/server/domain/dates";
import { getDay, getToday } from "@/server/queries/today";
import * as plans from "@/server/services/daily-plan.service";
import * as lists from "@/server/services/list.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TUE = asLocalDate("2026-12-08");
const SUN = asLocalDate("2026-12-13");
const DEADLINE = asLocalDate("2027-02-28");

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com", hidePremium: false },
  ]);
});

const nc150 = async (user = A, deadline: LocalDate | null = DEADLINE, today = TUE) =>
  (await lists.createListFromPreset(db, user, { presetKey: "neetcode150", deadline }, today))
    .listId;

const titles = async (date: LocalDate, user = A) =>
  (await getDay(db, user, date)).tasks.map((t) => t.title);

const rawTasks = async (date: LocalDate, user = A) => {
  const [plan] = await db
    .select()
    .from(dailyPlans)
    .where(and(eq(dailyPlans.userId, user), eq(dailyPlans.planDate, date)));
  return plan ? db.select().from(taskItems).where(eq(taskItems.dailyPlanId, plan.id)) : [];
};

describe("ensureDailyPlan", () => {
  it("plans NeetCode 150's first day and is idempotent", async () => {
    await nc150();
    const day = await getToday(db, A, TUE);
    expect(day.tasks.map((t) => t.title)).toEqual([
      "Contains Duplicate",
      "Valid Anagram",
      "Two Sum",
      "Group Anagrams",
    ]);
    expect(day.totals).toMatchObject({
      estMinutes: 95,
      available: 180,
      overloaded: false,
      done: 0,
      total: 4,
    });
    await plans.ensureDailyPlan(db, A, TUE);
    await plans.ensureDailyPlan(db, A, TUE);
    expect(await rawTasks(TUE)).toHaveLength(4);
  });

  it("does not duplicate under 10 concurrent calls", async () => {
    await nc150();
    await Promise.all(Array.from({ length: 10 }, () => plans.ensureDailyPlan(db, A, TUE)));
    expect(await rawTasks(TUE)).toHaveLength(4);
    expect(await db.select().from(dailyPlans)).toHaveLength(1);
  });

  it("brings nothing for a list without a deadline, and nothing new on a rest day", async () => {
    await nc150(A, null);
    expect((await getToday(db, A, TUE)).tasks).toEqual([]);
    await nc150(B, DEADLINE, SUN);
    const sunday = await getToday(db, B, SUN);
    expect(sunday.isRestDay).toBe(true);
    expect(sunday.tasks).toEqual([]);
  });

  it("carries unfinished tasks from the latest earlier plan, skipping empty days", async () => {
    await nc150();
    await getToday(db, A, TUE);
    const custom = await plans.addToToday(
      db,
      A,
      { kind: "custom", title: "Send 5 applications" },
      TUE,
    );
    await plans.skipTask(db, A, { taskId: (await getDay(db, A, TUE)).tasks[0].id });

    const fri = addDays(TUE, 3);
    const day = await getToday(db, A, fri);
    const carried = day.tasks.filter((t) => t.source === "carryover");
    expect(carried.map((t) => [t.title, t.carryCount])).toEqual([
      ["Valid Anagram", 1],
      ["Two Sum", 1],
      ["Group Anagrams", 1],
      ["Send 5 applications", 1],
    ]);
    // Carried problems count toward Friday's quota, so few or no new ones are added.
    const fresh = day.tasks.filter((t) => t.source === "auto_new").map((t) => t.title);
    expect(fresh.length).toBeLessThanOrEqual(2);

    const tue = await rawTasks(TUE);
    expect(tue.find((t) => t.id === custom.task.id)?.status).toBe("carried");
    expect(tue.filter((t) => t.status === "skipped")).toHaveLength(1);

    await plans.ensureDailyPlan(db, A, fri);
    expect((await rawTasks(fri)).filter((t) => t.source === "carryover")).toHaveLength(4);
  });

  it("adds by hand once and reports duplicates", async () => {
    await getToday(db, A, TUE);
    const first = await plans.addToToday(db, A, { kind: "problem", problemId: 1 }, TUE);
    const again = await plans.addToToday(db, A, { kind: "problem", problemId: 1 }, TUE);
    expect(first.duplicate).toBe(false);
    expect(again).toMatchObject({ duplicate: true, task: { id: first.task.id } });
    expect(first.task).toMatchObject({ source: "manual", pinned: true, estMinutes: 20 });
    await expect(
      plans.addToToday(db, A, { kind: "problem", problemId: 999999 }, TUE),
    ).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");
  });

  it("recomputes a list's untouched new problems, keeping done, pinned and carried ones", async () => {
    const listId = await nc150();
    await getToday(db, A, TUE);
    const [first, second] = (await getDay(db, A, TUE)).tasks;
    await plans.reorderTask(db, A, { taskId: second.id, beforeId: null, afterId: first.id });
    await plans.skipTask(db, A, { taskId: first.id });

    await lists.updateListDeadline(db, A, { listId, deadline: asLocalDate("2027-01-31") }, TUE);
    await plans.recomputeTodayForList(db, A, listId, TUE);
    const day = await getDay(db, A, TUE);
    expect(day.tasks.map((t) => t.title).slice(0, 2)).toEqual([
      "Valid Anagram",
      "Contains Duplicate",
    ]);
    expect(day.tasks.find((t) => t.title === "Contains Duplicate")?.status).toBe("skipped");
    const points = day.tasks.reduce(
      (s, t) => s + ({ Easy: 1, Medium: 2, Hard: 3 } as const)[t.problem!.difficulty],
      0,
    );
    expect(points).toBeGreaterThanOrEqual(8);

    await lists.setListArchived(db, A, { listId, archived: true });
    await plans.recomputeTodayForList(db, A, listId, TUE);
    expect(await titles(TUE)).toEqual(["Valid Anagram", "Contains Duplicate"]);
  });

  it("drops today's untouched tasks when the list is deleted", async () => {
    const listId = await nc150();
    await getToday(db, A, TUE);
    const [first] = (await getDay(db, A, TUE)).tasks;
    await plans.reorderTask(db, A, { taskId: first.id, beforeId: null, afterId: null });
    await lists.deleteList(db, A, { listId }, TUE);
    expect(await titles(TUE)).toEqual(["Contains Duplicate"]);
  });

  it("moves extras to tomorrow until the day fits", async () => {
    await nc150();
    await getToday(db, A, TUE);
    await plans.setAvailableMinutes(db, A, { minutes: 45 }, TUE);
    expect((await getDay(db, A, TUE)).totals.overloaded).toBe(true);
    expect(await plans.moveExtrasToTomorrow(db, A, TUE)).toEqual({ moved: 2 });
    const today = await getDay(db, A, TUE);
    expect(today.totals).toMatchObject({ estMinutes: 40, overloaded: false });
    expect(await titles(addDays(TUE, 1))).toEqual(["Group Anagrams", "Two Sum"]);
    // Moved-out problems still count toward today's quota, so nothing is topped back up.
    await plans.ensureDailyPlan(db, A, TUE);
    expect((await getDay(db, A, TUE)).tasks).toHaveLength(2);
  });

  it("pulls one more problem and deletes only hand-added tasks", async () => {
    await nc150();
    await getToday(db, A, TUE);
    const pulled = await plans.pullOneMore(db, A, TUE);
    expect(pulled.task.title).toBe("Top K Frequent Elements");
    const planned = (await getDay(db, A, TUE)).tasks[0];
    await expect(plans.deleteTask(db, A, { taskId: planned.id })).rejects.toSatisfy(
      (e) => e instanceof AppError && e.code === "CONFLICT",
    );
    await plans.deleteTask(db, A, { taskId: pulled.task.id });
    expect(await titles(TUE)).not.toContain("Top K Frequent Elements");
  });

  it("keeps users apart", async () => {
    await nc150();
    await getToday(db, A, TUE);
    const [task] = (await getDay(db, A, TUE)).tasks;
    const notFound = (p: Promise<unknown>) =>
      expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");
    await notFound(plans.skipTask(db, B, { taskId: task.id }));
    await notFound(plans.reorderTask(db, B, { taskId: task.id }));
    await notFound(plans.deleteTask(db, B, { taskId: task.id }));
    expect((await getDay(db, B, TUE)).tasks).toEqual([]);
  });
});
