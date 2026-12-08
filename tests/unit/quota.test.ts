import fc from "fast-check";
import { describe, expect, it } from "vitest";

import nc150 from "../../data/neetcode150.json";
import problems from "../../data/problems.neetcode.json";
import { addDays, asLocalDate, type LocalDate } from "@/server/domain/dates";
import {
  computeQuota,
  effectiveDays,
  UNIFORM_WEIGHTS,
  type Difficulty,
  type ProblemStatus,
  type QuotaInput,
} from "@/server/domain/quota";

const d = asLocalDate;
const BY_DIFFICULTY = { Easy: 1, Medium: 2, Hard: 3 };
const bySlug = new Map(problems.map((p) => [p.slug, p]));
const NC150 = nc150.map((i) => ({
  difficulty: bySlug.get(i.slug)!.difficulty as Difficulty,
  status: "not_started" as ProblemStatus,
}));

const golden: QuotaInput = {
  today: d("2026-12-08"),
  deadline: d("2027-02-28"),
  bufferDays: 7,
  restWeekdays: [0],
  items: NC150,
  weights: BY_DIFFICULTY,
  anchorDate: d("2026-12-08"),
  anchorDonePoints: 0,
  todayDonePoints: 0,
};

function markDone(n: number, from = NC150) {
  return from.map((it, i) => (i < n ? { ...it, status: "solved" as ProblemStatus } : it));
}

describe("computeQuota golden cases", () => {
  it("target 2027-02-21 with 65 effective days (Sundays off)", () => {
    const q = computeQuota(golden);
    expect(q.targetDate).toBe("2027-02-21");
    expect(q.effectiveDays).toBe(65);
  });

  it("uniform weights: 2.31/day, today's quota 3", () => {
    const q = computeQuota({ ...golden, weights: UNIFORM_WEIGHTS });
    expect(q.totalPoints).toBe(150);
    expect(q.rate).toBeCloseTo(2.31, 2);
    expect(q.todayQuotaPoints).toBe(3);
  });

  it("by difficulty: 293 points, 4.51/day, today's quota 5", () => {
    const q = computeQuota(golden);
    expect(q.totalPoints).toBe(293);
    expect(q.rate).toBeCloseTo(4.51, 2);
    expect(q.todayQuotaPoints).toBe(5);
    expect(q.status).toEqual({ kind: "on_track" });
  });

  it("deadline 2027-01-31: target 01-24, 41 days, quota 8", () => {
    const q = computeQuota({ ...golden, deadline: d("2027-01-31") });
    expect(q.targetDate).toBe("2027-01-24");
    expect(q.effectiveDays).toBe(41);
    expect(q.todayQuotaPoints).toBe(Math.ceil(293 / 41));
    expect(q.todayQuotaPoints).toBe(8);
  });

  it("no rest days gives 76 effective days", () => {
    expect(computeQuota({ ...golden, restWeekdays: [] }).effectiveDays).toBe(76);
  });

  it("today's quota is 0 on a rest day", () => {
    const q = computeQuota({ ...golden, today: d("2026-12-13"), anchorDate: d("2026-12-13") });
    expect(q.isRestDay).toBe(true);
    expect(q.todayQuotaPoints).toBe(0);
    expect(q.rate).toBeGreaterThan(0);
  });

  it("is overdue with everything remaining once the target has passed", () => {
    const q = computeQuota({ ...golden, today: d("2027-02-22") });
    expect(q.overdue).toBe(true);
    expect(q.effectiveDays).toBe(0);
    expect(q.todayQuotaPoints).toBe(293);
  });

  it("is overdue when no non-rest day is left before the target", () => {
    const q = computeQuota({
      ...golden,
      today: d("2027-02-21"),
      restWeekdays: [0],
      deadline: d("2027-02-28"),
    });
    // 2027-02-21 is a Sunday: no effective day, and today is a rest day.
    expect(q.overdue).toBe(true);
    expect(q.todayQuotaPoints).toBe(0);
  });

  it("does not drop today's quota after finishing a problem today", () => {
    const before = computeQuota(golden);
    const hard = NC150.findIndex((i) => i.difficulty === "Hard");
    const items = NC150.map((it, i) =>
      i === hard ? { ...it, status: "solved" as ProblemStatus } : it,
    );
    const after = computeQuota({ ...golden, items, todayDonePoints: 3 });
    expect(after.remainingPoints).toBe(290);
    expect(after.todayQuotaPoints).toBe(before.todayQuotaPoints);
    expect(after.rate).toBeCloseTo(before.rate, 9);
  });

  it("returns zero quota without a deadline", () => {
    const q = computeQuota({ ...golden, deadline: null });
    expect(q).toMatchObject({ rate: 0, todayQuotaPoints: 0, targetDate: null, overdue: false });
    expect(q.status).toEqual({ kind: "on_track" });
  });
});

describe("computeQuota progress status", () => {
  // Anchored on Tue 12-01; Tue..Mon before today minus Sunday 12-06 gives 6 elapsed days.
  const anchored = { ...golden, anchorDate: d("2026-12-01"), today: d("2026-12-08") };
  const totalEff = effectiveDays(d("2026-12-01"), d("2027-02-21"), [0]);
  const elapsed = effectiveDays(d("2026-12-01"), d("2026-12-07"), [0]);
  const baseRate = 293 / totalEff;

  it("is on track within half a day of the expected pace", () => {
    const expected = 293 * (elapsed / totalEff);
    let items = NC150;
    let done = 0;
    for (let i = 0; i < items.length && done + 2 <= expected; i++) {
      if (items[i].difficulty === "Medium") {
        items = items.map((it, j) => (j === i ? { ...it, status: "solved" as ProblemStatus } : it));
        done += 2;
      }
    }
    expect(Math.abs(done - expected)).toBeLessThan(0.5 * baseRate);
    expect(computeQuota({ ...anchored, items }).status).toEqual({ kind: "on_track" });
  });

  it("is behind with remedies after more than two days of slip", () => {
    const q = computeQuota(anchored);
    expect(elapsed).toBe(6);
    expect(q.status.kind).toBe("behind");
    if (q.status.kind === "behind") {
      expect(q.status.days).toBeCloseTo(6, 0);
      expect(q.status.points).toBe(Math.round(293 * (6 / totalEff)));
    }
    expect(q.offerRemedies).toBe(true);
  });

  it("is behind without remedies at two days or less", () => {
    const q = computeQuota({ ...anchored, anchorDate: d("2026-12-05") });
    expect(q.status.kind).toBe("behind");
    expect(q.offerRemedies).toBe(false);
  });

  it("is ahead after finishing more than expected", () => {
    const q = computeQuota({ ...golden, today: d("2026-12-09"), items: markDone(20) });
    expect(q.status.kind).toBe("ahead");
    expect(q.offerRemedies).toBe(false);
  });
});

describe("computeQuota properties", () => {
  const arbDate = fc
    .integer({ min: 0, max: 3650 })
    .map((n) => addDays(d("2025-01-01"), n) as LocalDate);
  const arbItems = fc.array(
    fc.record({
      difficulty: fc.constantFrom<Difficulty>("Easy", "Medium", "Hard"),
      status: fc.constantFrom<ProblemStatus>("not_started", "attempted", "solved", "mastered"),
    }),
    { maxLength: 60 },
  );
  const arbInput = fc.record({
    today: arbDate,
    deadlineOffset: fc.integer({ min: -30, max: 400 }),
    bufferDays: fc.integer({ min: 0, max: 14 }),
    restWeekdays: fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { maxLength: 6 }),
    items: arbItems,
  });
  type Arb = typeof arbInput extends fc.Arbitrary<infer T> ? T : never;
  const build = (x: Arb): QuotaInput => ({
    today: x.today,
    deadline: addDays(x.today, x.deadlineOffset),
    bufferDays: x.bufferDays,
    restWeekdays: x.restWeekdays,
    items: x.items,
    weights: BY_DIFFICULTY,
    anchorDate: x.today,
    anchorDonePoints: 0,
    todayDonePoints: 0,
  });

  it("quota is zero when nothing remains", () => {
    fc.assert(
      fc.property(arbInput, (x) => {
        const items = x.items.map((i) => ({ ...i, status: "solved" as ProblemStatus }));
        const q = computeQuota({ ...build(x), items });
        return q.todayQuotaPoints === 0 && q.remainingPoints === 0 && !q.overdue;
      }),
    );
  });

  it("a later deadline never raises the rate", () => {
    fc.assert(
      fc.property(arbInput, fc.integer({ min: 1, max: 60 }), (x, extra) => {
        const a = computeQuota(build(x));
        const b = computeQuota({ ...build(x), deadline: addDays(build(x).deadline!, extra) });
        return b.rate <= a.rate + 1e-9;
      }),
    );
  });

  it("quota is a whole number between 0 and the remaining points", () => {
    fc.assert(
      fc.property(arbInput, (x) => {
        const q = computeQuota(build(x));
        return (
          Number.isInteger(q.todayQuotaPoints) &&
          q.todayQuotaPoints >= 0 &&
          q.todayQuotaPoints <= q.remainingPoints
        );
      }),
    );
  });
});
