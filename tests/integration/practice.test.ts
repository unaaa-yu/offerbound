import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { practiceLogTags, profiles, userProblems } from "@/server/db/schema";
import { asLocalDate } from "@/server/domain/dates";
import { listLogs } from "@/server/queries/logs";
import * as lists from "@/server/services/list.service";
import * as practice from "@/server/services/practice.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TODAY = asLocalDate("2026-12-08");
const d = asLocalDate;
const TWO_SUM = 1;

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com" },
  ]);
});

const progress = async (userId: string, problemId: number) => {
  const [row] = await db
    .select()
    .from(userProblems)
    .where(and(eq(userProblems.userId, userId), eq(userProblems.problemId, problemId)));
  return row;
};

const log = (input: Partial<practice.LogInput> & Pick<practice.LogInput, "outcome">, user = A) =>
  practice.logPractice(db, user, { problemId: TWO_SUM, source: "quick", ...input }, TODAY);

describe("practice service", () => {
  it("records a log, its tags and the derived progress", async () => {
    const { log: row, userProblem } = await log({
      outcome: "with_hint",
      durationMin: 25,
      attempts: 2,
      errorTypes: ["edge_cases", "edge_cases"],
      notes: "  hash map  ",
    });
    expect(row).toMatchObject({
      practicedOn: "2026-12-08",
      durationMin: 25,
      attempts: 2,
      notes: "hash map",
    });
    expect(userProblem).toMatchObject({
      status: "solved",
      attemptsCount: 1,
      firstSolvedOn: "2026-12-08",
      lastAttemptOn: "2026-12-08",
    });
    const tags = await db.select().from(practiceLogTags).where(eq(practiceLogTags.logId, row.id));
    expect(tags.map((t) => t.patternSlug ?? t.errorType).sort()).toEqual([
      "arrays-hashing",
      "edge_cases",
    ]);
  });

  it("only moves status up", async () => {
    await log({ outcome: "solved_alone", practicedOn: d("2026-12-01") });
    const { userProblem } = await log({ outcome: "failed" });
    expect(userProblem).toMatchObject({
      status: "solved",
      attemptsCount: 2,
      firstSolvedOn: "2026-12-01",
      lastAttemptOn: "2026-12-08",
    });
  });

  it("keeps a status set by hand but still counts attempts", async () => {
    await lists.setProblemStatus(
      db,
      A,
      { problemId: TWO_SUM, status: "attempted" },
      d("2026-12-07"),
    );
    const { userProblem } = await log({ outcome: "solved_alone" });
    expect(userProblem).toMatchObject({
      status: "attempted",
      statusOverridden: true,
      attemptsCount: 1,
    });
    await practice.deleteLog(db, A, { logId: (await listLogs(db, A, {})).rows[0].id });
    expect(await progress(A, TWO_SUM)).toMatchObject({ status: "attempted", attemptsCount: 0 });
  });

  it("recomputes progress when a log is deleted", async () => {
    await log({ outcome: "failed", practicedOn: d("2026-12-01") });
    const { log: solve } = await log({ outcome: "solved_alone", practicedOn: d("2026-12-05") });
    await practice.deleteLog(db, A, { logId: solve.id });
    expect(await progress(A, TWO_SUM)).toMatchObject({
      status: "attempted",
      attemptsCount: 1,
      firstSolvedOn: null,
      lastAttemptOn: "2026-12-01",
    });
    const { rows } = await listLogs(db, A, {});
    await practice.deleteLog(db, A, { logId: rows[0].id });
    expect(await progress(A, TWO_SUM)).toMatchObject({
      status: "not_started",
      attemptsCount: 0,
      lastAttemptOn: null,
    });
  });

  it("recomputes progress when a log is edited", async () => {
    const { log: row } = await log({ outcome: "failed" });
    const res = await practice.updateLog(
      db,
      A,
      {
        logId: row.id,
        outcome: "solved_alone",
        practicedOn: d("2026-12-06"),
        errorTypes: ["complexity"],
      },
      TODAY,
    );
    expect(res.userProblem).toMatchObject({ status: "solved", firstSolvedOn: "2026-12-06" });
    const { rows } = await listLogs(db, A, {});
    expect(rows[0]).toMatchObject({
      outcome: "solved_alone",
      patternTags: ["arrays-hashing"],
      errorTypes: ["complexity"],
    });
  });

  it("rejects future dates and unknown problems", async () => {
    const conflict = (p: Promise<unknown>) =>
      expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "CONFLICT");
    await conflict(log({ outcome: "failed", practicedOn: d("2026-12-09") }));
    const { log: row } = await log({ outcome: "failed" });
    await conflict(
      practice.updateLog(db, A, { logId: row.id, practicedOn: d("2027-01-01") }, TODAY),
    );
    await expect(log({ outcome: "failed", problemId: 999999 })).rejects.toSatisfy(
      (e) => e instanceof AppError && e.code === "NOT_FOUND",
    );
  });

  it("hides one user's logs from another", async () => {
    const { log: row } = await log({ outcome: "failed" });
    const notFound = (p: Promise<unknown>) =>
      expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");
    await notFound(practice.deleteLog(db, B, { logId: row.id }));
    await notFound(practice.updateLog(db, B, { logId: row.id, outcome: "solved_alone" }, TODAY));
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    await notFound(log({ outcome: "failed", listId }, B));
    expect((await listLogs(db, B, {})).rows).toEqual([]);
    expect(await progress(A, TWO_SUM)).toMatchObject({ status: "attempted" });
  });
});

describe("listLogs", () => {
  it("filters and pages newest first", async () => {
    for (let i = 1; i <= 5; i++) {
      await log({ outcome: i % 2 ? "failed" : "with_hint", practicedOn: d(`2026-12-0${i}`) });
    }
    await log({
      outcome: "failed",
      problemId: 15,
      practicedOn: d("2026-12-03"),
      errorTypes: ["no_idea"],
    });

    const first = await listLogs(db, A, { limit: 4 });
    expect(first.rows.map((r) => r.practicedOn)).toEqual([
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
      "2026-12-03",
    ]);
    const second = await listLogs(db, A, { limit: 4, cursor: first.nextCursor! });
    expect(second.rows.map((r) => r.practicedOn)).toEqual(["2026-12-02", "2026-12-01"]);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.rows, ...second.rows].map((r) => r.id);
    expect(new Set(ids).size).toBe(6);

    expect((await listLogs(db, A, { outcome: "with_hint" })).rows).toHaveLength(2);
    expect(
      (await listLogs(db, A, { from: d("2026-12-02"), to: d("2026-12-03") })).rows,
    ).toHaveLength(3);
    expect(
      (await listLogs(db, A, { pattern: "two-pointers" })).rows.map((r) => r.problem.id),
    ).toEqual([15]);
    expect((await listLogs(db, A, { errorType: "no_idea" })).rows).toHaveLength(1);
    expect((await listLogs(db, A, { cursor: "garbage" })).rows).toHaveLength(6);
  });
});
