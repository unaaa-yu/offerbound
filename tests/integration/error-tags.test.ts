import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { practiceLogs, practiceLogTags, profiles } from "@/server/db/schema";
import { asLocalDate } from "@/server/domain/dates";
import { listLogs } from "@/server/queries/logs";
import * as tags from "@/server/services/error-tags.service";
import * as practice from "@/server/services/practice.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TODAY = asLocalDate("2026-12-08");

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com" },
    { id: B, email: "b@example.com" },
  ]);
});

const rejects = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === code);

describe("custom error tags", () => {
  it("creates, lists in creation order and trims names", async () => {
    const a = await tags.createErrorTag(db, A, { label: "  Forgot   to sort " });
    const b = await tags.createErrorTag(db, A, { label: "Recursion base case" });
    expect(a.label).toBe("Forgot to sort");
    expect(await tags.listErrorTags(db, A)).toEqual([a, b]);
    expect(await tags.listErrorTags(db, B)).toEqual([]);
  });

  it("rejects duplicates, built-in names, empty and long names", async () => {
    await tags.createErrorTag(db, A, { label: "Forgot to sort" });
    await rejects(tags.createErrorTag(db, A, { label: "forgot TO sort" }), "CONFLICT");
    await rejects(tags.createErrorTag(db, A, { label: "Missed edge cases" }), "CONFLICT");
    await rejects(tags.createErrorTag(db, A, { label: "   " }), "CONFLICT");
    await rejects(tags.createErrorTag(db, A, { label: "x".repeat(41) }), "CONFLICT");
    expect(await tags.createErrorTag(db, B, { label: "Forgot to sort" })).toBeTruthy();
  });

  it(`stops at ${tags.MAX_ERROR_TAGS} tags`, async () => {
    for (let i = 0; i < tags.MAX_ERROR_TAGS; i++) {
      await tags.createErrorTag(db, A, { label: `Tag ${i}` });
    }
    await rejects(tags.createErrorTag(db, A, { label: "One more" }), "CONFLICT");
  });

  it("renames, refusing a clash with another tag", async () => {
    const a = await tags.createErrorTag(db, A, { label: "Forgot to sort" });
    await tags.createErrorTag(db, A, { label: "Off by one" });
    expect(await tags.renameErrorTag(db, A, { id: a.id, label: "forgot to SORT" })).toEqual({
      id: a.id,
      label: "forgot to SORT",
    });
    await rejects(tags.renameErrorTag(db, A, { id: a.id, label: "off by one" }), "CONFLICT");
    await rejects(tags.renameErrorTag(db, B, { id: a.id, label: "Mine now" }), "NOT_FOUND");
    await rejects(tags.deleteErrorTag(db, B, { id: a.id }), "NOT_FOUND");
  });

  it("tags logs, filters by tag, and keeps the log when the tag is deleted", async () => {
    const tag = await tags.createErrorTag(db, A, { label: "Forgot to sort" });
    const { log } = await practice.logPractice(
      db,
      A,
      {
        problemId: 1,
        outcome: "failed",
        source: "quick",
        errorTypes: ["edge_cases"],
        customErrorTagIds: [tag.id],
      },
      TODAY,
    );
    await practice.logPractice(db, A, { problemId: 15, outcome: "failed", source: "quick" }, TODAY);

    const tagged = await listLogs(db, A, { errorTagId: tag.id });
    expect(tagged.rows.map((r) => r.id)).toEqual([log.id]);
    expect(tagged.rows[0].customErrors).toEqual([tag]);
    expect(tagged.rows[0].errorTypes).toEqual(["edge_cases"]);

    await tags.renameErrorTag(db, A, { id: tag.id, label: "Sorting" });
    expect((await listLogs(db, A, { errorTagId: tag.id })).rows[0].customErrors[0].label).toBe(
      "Sorting",
    );

    await tags.deleteErrorTag(db, A, { id: tag.id });
    expect(await db.select().from(practiceLogs).where(eq(practiceLogs.id, log.id))).toHaveLength(1);
    const remaining = await db
      .select()
      .from(practiceLogTags)
      .where(eq(practiceLogTags.logId, log.id));
    expect(remaining.map((t) => t.patternSlug ?? t.errorType).sort()).toEqual([
      "arrays-hashing",
      "edge_cases",
    ]);
  });

  it("refuses another user's tag on a log, and edits custom tags", async () => {
    const theirs = await tags.createErrorTag(db, B, { label: "Theirs" });
    await rejects(
      practice.logPractice(
        db,
        A,
        { problemId: 1, outcome: "failed", source: "quick", customErrorTagIds: [theirs.id] },
        TODAY,
      ),
      "NOT_FOUND",
    );
    const mine = await tags.createErrorTag(db, A, { label: "Mine" });
    const { log } = await practice.logPractice(
      db,
      A,
      { problemId: 1, outcome: "failed", source: "quick", customErrorTagIds: [mine.id] },
      TODAY,
    );
    await rejects(
      practice.updateLog(db, A, { logId: log.id, customErrorTagIds: [theirs.id] }, TODAY),
      "NOT_FOUND",
    );
    await practice.updateLog(db, A, { logId: log.id, errorTypes: ["complexity"] }, TODAY);
    const [row] = (await listLogs(db, A, {})).rows;
    expect(row.customErrors).toEqual([mine]);
    expect(row.errorTypes).toEqual(["complexity"]);
    await practice.updateLog(db, A, { logId: log.id, customErrorTagIds: [] }, TODAY);
    expect((await listLogs(db, A, {})).rows[0].customErrors).toEqual([]);
  });
});
