import { describe, expect, it } from "vitest";

import { asLocalDate } from "@/server/domain/dates";
import { levelFor, streak, totalXp, xpForLog, type XpLog } from "@/server/domain/progress";

const d = asLocalDate;

describe("xpForLog", () => {
  it("follows the outcome by difficulty table", () => {
    expect(xpForLog("solved_alone", "Easy")).toBe(10);
    expect(xpForLog("solved_alone", "Hard")).toBe(30);
    expect(xpForLog("with_hint", "Medium")).toBe(14);
    expect(xpForLog("saw_solution", "Hard")).toBe(12);
    expect(xpForLog("failed", "Easy")).toBe(2);
  });
});

describe("totalXp", () => {
  const log = (over: Partial<XpLog>): XpLog => ({
    problemId: 1,
    practicedOn: d("2026-12-08"),
    outcome: "solved_alone",
    difficulty: "Easy",
    ...over,
  });

  it("counts a problem once per day, at its best outcome", () => {
    expect(totalXp([log({ outcome: "failed" }), log({}), log({ outcome: "with_hint" })], 0)).toBe(
      10,
    );
  });

  it("counts the same problem again on another day", () => {
    expect(totalXp([log({}), log({ practicedOn: d("2026-12-09") })], 0)).toBe(20);
  });

  it("adds 20 per quota day", () => {
    expect(totalXp([log({})], 2)).toBe(50);
  });
});

describe("levelFor", () => {
  it("starts at level 1", () => {
    expect(levelFor(0)).toEqual({ level: 1, intoLevel: 0, toNext: 100 });
  });

  it("levels up exactly at each threshold", () => {
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toEqual({ level: 2, intoLevel: 0, toNext: 150 });
    expect(levelFor(249).level).toBe(2);
    expect(levelFor(250)).toEqual({ level: 3, intoLevel: 0, toNext: 200 });
  });
});

describe("streak", () => {
  const days = (...ds: string[]) => new Set(ds);
  // 2026-12-06 is a Sunday.
  const SUN = [0];

  it("is zero with no practice", () => {
    expect(streak(days(), d("2026-12-08"), SUN)).toBe(0);
  });

  it("counts consecutive days ending today", () => {
    expect(streak(days("2026-12-07", "2026-12-08"), d("2026-12-08"), SUN)).toBe(2);
  });

  it("keeps yesterday's streak while today is not logged yet", () => {
    expect(streak(days("2026-12-07", "2026-12-08"), d("2026-12-09"), SUN)).toBe(2);
  });

  it("skips rest days without breaking", () => {
    expect(streak(days("2026-12-05", "2026-12-07"), d("2026-12-07"), SUN)).toBe(2);
  });

  it("counts practice on a rest day", () => {
    expect(streak(days("2026-12-05", "2026-12-06", "2026-12-07"), d("2026-12-07"), SUN)).toBe(3);
  });

  it("breaks on a missed working day", () => {
    expect(streak(days("2026-12-03", "2026-12-05"), d("2026-12-05"), SUN)).toBe(1);
  });

  it("is zero when yesterday and today were both missed", () => {
    expect(streak(days("2026-12-03"), d("2026-12-05"), SUN)).toBe(0);
  });
});
