import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { profiles } from "@/server/db/schema";
import { addDays, asLocalDate, type LocalDate } from "@/server/domain/dates";
import { getCalendarMonth } from "@/server/queries/calendar";
import { getDay, getToday } from "@/server/queries/today";
import * as plans from "@/server/services/daily-plan.service";

import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TUE = asLocalDate("2026-12-08");
const FRI = addDays(TUE, 3);

beforeEach(async () => {
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com", hidePremium: false },
  ]);
});

const conflict = (p: Promise<unknown>) =>
  expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "CONFLICT");

/** A custom task left open from Tuesday to Friday, carried three times. */
async function carriedThrice(title = "Mock interview prep") {
  await plans.addToToday(db, A, { kind: "custom", title }, TUE);
  for (let d = 1; d <= 3; d++) await getToday(db, A, addDays(TUE, d));
  const task = (await getDay(db, A, FRI)).tasks.find((t) => t.title === title)!;
  expect(task.carryCount).toBe(3);
  return task;
}

describe("resolveCarried", () => {
  it("keep pins the task so it stops asking", async () => {
    const task = await carriedThrice();
    await plans.resolveCarried(db, A, { taskId: task.id, action: "keep" }, FRI);
    const after = (await getDay(db, A, FRI)).tasks.find((t) => t.id === task.id)!;
    expect(after).toMatchObject({ pinned: true, status: "todo", carryCount: 3 });
  });

  it("drop skips the task and it is not carried again", async () => {
    const task = await carriedThrice();
    await plans.resolveCarried(db, A, { taskId: task.id, action: "drop" }, FRI);
    expect((await getDay(db, A, FRI)).tasks[0].status).toBe("skipped");
    expect((await getToday(db, A, addDays(FRI, 1))).tasks).toEqual([]);
  });

  it("reschedule moves it to the chosen day with a fresh count", async () => {
    const task = await carriedThrice();
    const target = addDays(FRI, 4);
    await plans.resolveCarried(db, A, { taskId: task.id, action: "reschedule", date: target }, FRI);
    expect((await getDay(db, A, FRI)).tasks).toEqual([]);
    // Days in between don't pick it up; the target day has it once.
    expect((await getToday(db, A, addDays(FRI, 1))).tasks).toEqual([]);
    const moved = (await getToday(db, A, target)).tasks;
    expect(moved.map((t) => [t.title, t.carryCount, t.pinned])).toEqual([
      ["Mock interview prep", 0, true],
    ]);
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
