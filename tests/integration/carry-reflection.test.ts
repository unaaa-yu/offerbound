import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { eq } from "drizzle-orm";

import { listItems, profiles } from "@/server/db/schema";
import { addDays, asLocalDate, type LocalDate } from "@/server/domain/dates";
import { comparePositions } from "@/server/domain/ordering";
import { getCalendarMonth } from "@/server/queries/calendar";
import { getDay, getToday } from "@/server/queries/today";
import * as plans from "@/server/services/daily-plan.service";
import * as lists from "@/server/services/list.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TUE = asLocalDate("2026-12-08");
const FRI = addDays(TUE, 3);

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com", hidePremium: false },
  ]);
});

const conflict = (p: Promise<unknown>) =>
  expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "CONFLICT");

/** NeetCode 150's first planned problem, left open from Tuesday to Friday. */
async function carriedThrice() {
  await lists.createListFromPreset(
    db,
    A,
    { presetKey: "neetcode150", deadline: asLocalDate("2027-02-28") },
    TUE,
  );
  await getToday(db, A, TUE);
  for (let d = 1; d <= 3; d++) await getToday(db, A, addDays(TUE, d));
  const task = (await getDay(db, A, FRI)).tasks.find((t) => t.title === "Contains Duplicate")!;
  expect(task).toMatchObject({ carryCount: 3, pinned: false });
  return task;
}

const onDay = async (date: LocalDate, title = "Contains Duplicate") =>
  (await getDay(db, A, date)).tasks.filter((t) => t.title === title);

describe("resolveCarried", () => {
  it("keep pins the task and restarts its count", async () => {
    const task = await carriedThrice();
    await plans.resolveCarried(db, A, { taskId: task.id, action: "keep" }, FRI);
    expect(await onDay(FRI)).toMatchObject([{ pinned: true, status: "todo", carryCount: 0 }]);
    await getToday(db, A, addDays(FRI, 1));
    expect(await onDay(addDays(FRI, 1))).toMatchObject([{ carryCount: 1, pinned: true }]);
  });

  it("drop skips the task and sends the problem to the back of its list", async () => {
    const task = await carriedThrice();
    await plans.resolveCarried(db, A, { taskId: task.id, action: "drop" }, FRI);
    expect(await onDay(FRI)).toMatchObject([{ status: "skipped" }]);
    await getToday(db, A, addDays(FRI, 1));
    expect(await onDay(addDays(FRI, 1))).toEqual([]);
    const items = await db
      .select({ problemId: listItems.problemId, position: listItems.position })
      .from(listItems)
      .where(eq(listItems.userId, A));
    const last = items.reduce((a, b) => (comparePositions(a.position, b.position) > 0 ? a : b));
    expect(last.problemId).toBe(task.problem!.id);
    expect(items).toHaveLength(150);
  });

  it("reschedule moves it to the chosen day with a fresh count", async () => {
    const task = await carriedThrice();
    const target = addDays(FRI, 4);
    await plans.resolveCarried(db, A, { taskId: task.id, action: "reschedule", date: target }, FRI);
    expect(await onDay(FRI)).toEqual([]);
    // Days in between don't pick it up; the target day has it once.
    await getToday(db, A, addDays(FRI, 1));
    expect(await onDay(addDays(FRI, 1))).toEqual([]);
    await getToday(db, A, target);
    expect(await onDay(target)).toMatchObject([{ carryCount: 0, pinned: true, status: "todo" }]);
  });

  it("refuses past or same-day reschedules and tasks that are not today's", async () => {
    const task = await carriedThrice();
    await conflict(
      plans.resolveCarried(db, A, { taskId: task.id, action: "reschedule", date: FRI }, FRI),
    );
    await conflict(
      plans.resolveCarried(db, A, { taskId: task.id, action: "keep" }, addDays(FRI, 1)),
    );
    await expect(
      plans.resolveCarried(db, B, { taskId: task.id, action: "drop" }, FRI),
    ).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");
  });
});

describe("saveReflection and calendar", () => {
  it("counts tasks that moved on as planned on their original day", async () => {
    await carriedThrice();
    const tue = await getDay(db, A, TUE, { past: true });
    expect(tue.tasks.map((t) => t.status)).toEqual(["carried", "carried", "carried", "carried"]);
    expect(tue.totals).toMatchObject({ done: 0, total: 4 });
    expect((await getDay(db, A, TUE)).tasks).toEqual([]);
    const days = (await getCalendarMonth(db, A, "2026-12")).weeks.flat();
    expect(days.find((d) => d.date === TUE)).toMatchObject({ done: 0, total: 4 });
  });

  it("saves reflection for today or earlier and shows it on the calendar", async () => {
    await plans.addToToday(db, A, { kind: "custom", title: "Read DDIA ch. 5" }, TUE);
    const [task] = (await getDay(db, A, TUE)).tasks;
    const { completeTask } = await import("@/server/services/task-completion.service");
    await completeTask(db, A, { taskId: task.id }, TUE);
    await plans.saveReflection(
      db,
      A,
      { date: TUE, reflection: "  Sliding window clicked.  ", mood: 4 },
      TUE,
    );
    const yesterday = addDays(TUE, -1);
    await plans.saveReflection(db, A, { date: yesterday, reflection: "", mood: 2 }, TUE);
    await conflict(
      plans.saveReflection(db, A, { date: addDays(TUE, 1), reflection: "x", mood: 3 }, TUE),
    );

    expect((await getDay(db, A, TUE)).plan).toMatchObject({
      reflection: "Sliding window clicked.",
      mood: 4,
    });
    const month = await getCalendarMonth(db, A, "2026-12");
    const days = month.weeks.flat();
    expect(month.weeks.every((w) => w.length === 7)).toBe(true);
    expect(days[0].date).toBe("2026-11-30");
    expect(days.at(-1)!.date).toBe("2027-01-03");
    const byDate = (d: LocalDate) => days.find((x) => x.date === d)!;
    expect(byDate(TUE)).toMatchObject({ done: 1, total: 1, hasReflection: true, mood: 4 });
    expect(byDate(yesterday)).toMatchObject({ total: 0, hasReflection: false, mood: 2 });
    expect(month).toMatchObject({ prev: "2026-11", next: "2027-01" });
    expect((await getCalendarMonth(db, B, "2026-12")).weeks.flat().some((d) => d.total)).toBe(
      false,
    );
  });
});
