import { describe, expect, it } from "vitest";

import {
  dailyPlans,
  patterns,
  practiceLogTags,
  practiceLogs,
  problems,
  profiles,
  taskItems,
} from "@/server/db/schema";

import { testDb as db } from "./setup";

const USER = "00000000-0000-4000-8000-000000000001";

async function seedBasics() {
  await db.insert(profiles).values({ id: USER, email: "me@example.com" });
  await db
    .insert(patterns)
    .values({ slug: "arrays-hashing", name: "Arrays & Hashing", sortOrder: 1 });
  await db.insert(problems).values({
    id: 217,
    slug: "contains-duplicate",
    title: "Contains Duplicate",
    difficulty: "Easy",
    url: "https://leetcode.com/problems/contains-duplicate/",
    patternSlug: "arrays-hashing",
  });
  const [plan] = await db
    .insert(dailyPlans)
    .values({ userId: USER, planDate: "2026-12-08", availableMinutes: 180 })
    .returning();
  return plan;
}

function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } };
  return e.cause?.code ?? e.code;
}

async function expectPgError(p: Promise<unknown>, code: string, constraint: string) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err, `expected ${constraint} to reject`).toBeDefined();
  expect(pgCode(err)).toBe(code);
  expect(String((err as { cause?: unknown }).cause ?? err)).toContain(constraint);
}

const baseTask = {
  userId: USER,
  title: "Contains Duplicate",
  estMinutes: 20,
  position: "a0",
  source: "auto_new" as const,
  originDate: "2026-12-08",
};

describe("schema constraints", () => {
  it("applies profile defaults: 180 minutes, Sunday rest, 1/2/3 weights", async () => {
    await seedBasics();
    const [p] = await db.select().from(profiles);
    expect(p.dailyAvailableMinutes).toBe(180);
    expect(p.restWeekdays).toEqual([0]);
    expect(p.weightMode).toBe("by_difficulty");
    expect(p.difficultyWeights).toEqual({ Easy: 1, Medium: 2, Hard: 3 });
  });

  it("allows one daily plan per user and date", async () => {
    await seedBasics();
    await expectPgError(
      db.insert(dailyPlans).values({ userId: USER, planDate: "2026-12-08", availableMinutes: 60 }),
      "23505",
      "daily_plans_user_date_uq",
    );
    await db
      .insert(dailyPlans)
      .values({ userId: USER, planDate: "2026-12-09", availableMinutes: 60 });
  });

  it("allows one task per plan and dedupe key", async () => {
    const plan = await seedBasics();
    const row = {
      ...baseTask,
      dailyPlanId: plan.id,
      kind: "problem" as const,
      problemId: 217,
      dedupeKey: "problem:217",
    };
    await db.insert(taskItems).values(row);
    await expectPgError(db.insert(taskItems).values(row), "23505", "task_items_dedupe_uq");
    await db.insert(taskItems).values({ ...row, kind: "review", dedupeKey: "review:217" });
  });

  it("requires the typed reference that matches the task kind", async () => {
    const plan = await seedBasics();
    await expectPgError(
      db
        .insert(taskItems)
        .values({ ...baseTask, dailyPlanId: plan.id, kind: "problem", dedupeKey: "problem:x" }),
      "23514",
      "task_ref_ck",
    );
    await expectPgError(
      db
        .insert(taskItems)
        .values({
          ...baseTask,
          dailyPlanId: plan.id,
          kind: "paper",
          problemId: 217,
          dedupeKey: "paper:x",
        }),
      "23514",
      "task_ref_ck",
    );
    await db
      .insert(taskItems)
      .values({ ...baseTask, dailyPlanId: plan.id, kind: "custom", dedupeKey: "custom:1" });
  });

  it("requires exactly one tag value matching the layer", async () => {
    await seedBasics();
    const [log] = await db
      .insert(practiceLogs)
      .values({
        userId: USER,
        problemId: 217,
        practicedOn: "2026-12-08",
        outcome: "with_hint",
        source: "quick",
      })
      .returning();
    await db
      .insert(practiceLogTags)
      .values({ logId: log.id, layer: "pattern", patternSlug: "arrays-hashing" });
    await db
      .insert(practiceLogTags)
      .values({ logId: log.id, layer: "error", errorType: "edge_cases" });
    await expectPgError(
      db
        .insert(practiceLogTags)
        .values({ logId: log.id, layer: "pattern", errorType: "edge_cases" }),
      "23514",
      "tag_layer_ck",
    );
    await expectPgError(
      db.insert(practiceLogTags).values({
        logId: log.id,
        layer: "error",
        errorType: "edge_cases",
        patternSlug: "arrays-hashing",
      }),
      "23514",
      "tag_layer_ck",
    );
  });

  it("cascades a profile delete to its plans and tasks", async () => {
    const plan = await seedBasics();
    await db
      .insert(taskItems)
      .values({ ...baseTask, dailyPlanId: plan.id, kind: "custom", dedupeKey: "custom:1" });
    await db.delete(profiles);
    expect(await db.select().from(dailyPlans)).toHaveLength(0);
    expect(await db.select().from(taskItems)).toHaveLength(0);
  });
});
