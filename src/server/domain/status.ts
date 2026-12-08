import type { LocalDate } from "./dates";
import type { ProblemStatus } from "./quota";

export type Outcome = "solved_alone" | "with_hint" | "saw_solution" | "failed";

const RANK: Record<ProblemStatus, number> = {
  not_started: 0,
  attempted: 1,
  solved: 2,
  mastered: 3,
};

export function statusForOutcome(outcome: Outcome): ProblemStatus {
  return outcome === "solved_alone" || outcome === "with_hint" ? "solved" : "attempted";
}

const isSolving = (outcome: Outcome) => statusForOutcome(outcome) === "solved";

export function maxStatus(a: ProblemStatus, b: ProblemStatus): ProblemStatus {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Status after one more log: never goes down, and a manual override always wins. */
export function deriveStatus(
  prev: ProblemStatus,
  outcome: Outcome,
  overridden: boolean,
): ProblemStatus {
  return overridden ? prev : maxStatus(prev, statusForOutcome(outcome));
}

export type LogFact = { practicedOn: LocalDate; outcome: Outcome };

export type Progress = {
  status: ProblemStatus;
  attemptsCount: number;
  firstSolvedOn: LocalDate | null;
  lastAttemptOn: LocalDate | null;
};

/** Progress rebuilt from the logs that remain, for a problem whose status was not set by hand. */
export function recomputeProgress(logs: readonly LogFact[]): Progress {
  let status: ProblemStatus = "not_started";
  let firstSolvedOn: LocalDate | null = null;
  let lastAttemptOn: LocalDate | null = null;
  for (const log of logs) {
    status = deriveStatus(status, log.outcome, false);
    if (isSolving(log.outcome) && (firstSolvedOn === null || log.practicedOn < firstSolvedOn)) {
      firstSolvedOn = log.practicedOn;
    }
    if (lastAttemptOn === null || log.practicedOn > lastAttemptOn) lastAttemptOn = log.practicedOn;
  }
  return { status, attemptsCount: logs.length, firstSolvedOn, lastAttemptOn };
}
