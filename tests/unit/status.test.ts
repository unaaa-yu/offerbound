import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { addDays, asLocalDate } from "@/server/domain/dates";
import type { ProblemStatus } from "@/server/domain/quota";
import {
  deriveStatus,
  maxStatus,
  recomputeProgress,
  type LogFact,
  type Outcome,
} from "@/server/domain/status";

const STATUSES: ProblemStatus[] = ["not_started", "attempted", "solved", "mastered"];
const OUTCOMES: Outcome[] = ["solved_alone", "with_hint", "saw_solution", "failed"];
const rank = (s: ProblemStatus) => STATUSES.indexOf(s);
const d = asLocalDate;

const status = fc.constantFrom(...STATUSES);
const outcome = fc.constantFrom(...OUTCOMES);
const log = fc.record({
  practicedOn: fc.integer({ min: 0, max: 400 }).map((n) => addDays(d("2026-01-01"), n)),
  outcome,
});

describe("deriveStatus", () => {
  it.each([
    ["not_started", "solved_alone", "solved"],
    ["not_started", "with_hint", "solved"],
    ["not_started", "saw_solution", "attempted"],
    ["not_started", "failed", "attempted"],
    ["attempted", "with_hint", "solved"],
    ["solved", "failed", "solved"],
    ["mastered", "solved_alone", "mastered"],
    ["mastered", "failed", "mastered"],
  ] as const)("%s + %s → %s", (prev, out, next) => {
    expect(deriveStatus(prev, out, false)).toBe(next);
  });

  it("never goes down", () => {
    fc.assert(
      fc.property(status, outcome, (prev, out) => {
        expect(rank(deriveStatus(prev, out, false))).toBeGreaterThanOrEqual(rank(prev));
      }),
    );
  });

  it("keeps a manual status", () => {
    fc.assert(
      fc.property(status, outcome, (prev, out) => {
        expect(deriveStatus(prev, out, true)).toBe(prev);
      }),
    );
  });

  it("never derives mastered from a log", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ProblemStatus>("not_started", "attempted", "solved"),
        outcome,
        (prev, out) => {
          expect(deriveStatus(prev, out, false)).not.toBe("mastered");
        },
      ),
    );
  });
});

describe("recomputeProgress", () => {
  it("is empty with no logs", () => {
    expect(recomputeProgress([])).toEqual({
      status: "not_started",
      attemptsCount: 0,
      firstSolvedOn: null,
      lastAttemptOn: null,
    });
  });

  it("finds the earliest solve and latest attempt regardless of order", () => {
    const logs: LogFact[] = [
      { practicedOn: d("2026-03-05"), outcome: "failed" },
      { practicedOn: d("2026-03-09"), outcome: "with_hint" },
      { practicedOn: d("2026-03-07"), outcome: "solved_alone" },
      { practicedOn: d("2026-03-01"), outcome: "saw_solution" },
    ];
    expect(recomputeProgress(logs)).toEqual({
      status: "solved",
      attemptsCount: 4,
      firstSolvedOn: "2026-03-07",
      lastAttemptOn: "2026-03-09",
    });
  });

  it("matches folding deriveStatus over the logs, in any order", () => {
    fc.assert(
      fc.property(fc.array(log, { maxLength: 20 }), (logs) => {
        const folded = logs.reduce<ProblemStatus>(
          (s, l) => deriveStatus(s, l.outcome, false),
          "not_started",
        );
        const shuffled = [...logs].reverse();
        expect(recomputeProgress(logs).status).toBe(folded);
        expect(recomputeProgress(shuffled)).toEqual(recomputeProgress(logs));
      }),
    );
  });

  it("maxStatus is commutative", () => {
    fc.assert(
      fc.property(status, status, (a, b) => {
        expect(maxStatus(a, b)).toBe(maxStatus(b, a));
      }),
    );
  });
});
