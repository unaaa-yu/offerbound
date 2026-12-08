import { addDays, diffDays, eachDay, weekday, type LocalDate } from "./dates";

export type Difficulty = "Easy" | "Medium" | "Hard";
export type ProblemStatus = "not_started" | "attempted" | "solved" | "mastered";
export type Weights = Record<Difficulty, number>;

export const UNIFORM_WEIGHTS: Weights = { Easy: 1, Medium: 1, Hard: 1 };

export type QuotaInput = {
  today: LocalDate;
  deadline: LocalDate | null;
  bufferDays: number;
  restWeekdays: readonly number[];
  items: readonly { difficulty: Difficulty; status: ProblemStatus }[];
  weights: Weights;
  anchorDate: LocalDate;
  anchorDonePoints: number;
  /** Points of new problems completed today; keeps today's quota from dropping as you finish. */
  todayDonePoints: number;
};

export type QuotaStatus =
  { kind: "on_track" } | { kind: "behind" | "ahead"; points: number; days: number };

export type QuotaResult = {
  totalPoints: number;
  donePoints: number;
  remainingPoints: number;
  effectiveDays: number;
  rate: number;
  todayQuotaPoints: number;
  status: QuotaStatus;
  offerRemedies: boolean;
  targetDate: LocalDate | null;
  isRestDay: boolean;
  overdue: boolean;
};

const EPS = 1e-9;

export const isDone = (s: ProblemStatus) => s === "solved" || s === "mastered";

/** Non-rest days from `from` to `target`, both inclusive. */
export function effectiveDays(from: LocalDate, target: LocalDate, rest: readonly number[]): number {
  if (diffDays(target, from) < 0) return 0;
  return eachDay(from, target).filter((d) => !rest.includes(weekday(d))).length;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeQuota(i: QuotaInput): QuotaResult {
  let totalPoints = 0;
  let donePoints = 0;
  for (const item of i.items) {
    const w = i.weights[item.difficulty];
    totalPoints += w;
    if (isDone(item.status)) donePoints += w;
  }
  const remainingPoints = totalPoints - donePoints;
  const isRestDay = i.restWeekdays.includes(weekday(i.today));
  const base = { totalPoints, donePoints, remainingPoints, isRestDay };

  if (!i.deadline) {
    return {
      ...base,
      effectiveDays: 0,
      rate: 0,
      todayQuotaPoints: 0,
      status: { kind: "on_track" },
      offerRemedies: false,
      targetDate: null,
      overdue: false,
    };
  }

  const targetDate = addDays(i.deadline, -i.bufferDays);
  const remainingAtStart = remainingPoints + i.todayDonePoints;
  const eff = effectiveDays(i.today, targetDate, i.restWeekdays);

  const totalEff = Math.max(effectiveDays(i.anchorDate, targetDate, i.restWeekdays), 1);
  const elapsedEff = effectiveDays(i.anchorDate, addDays(i.today, -1), i.restWeekdays);
  const anchorRemaining = totalPoints - i.anchorDonePoints;
  const baseRate = anchorRemaining / totalEff;
  const expectedDone = i.anchorDonePoints + anchorRemaining * Math.min(elapsedEff / totalEff, 1);
  const delta = donePoints - expectedDone;

  let status: QuotaStatus = { kind: "on_track" };
  if (baseRate > EPS && Math.abs(delta) >= 0.5 * baseRate) {
    status = {
      kind: delta < 0 ? "behind" : "ahead",
      points: Math.round(Math.abs(delta)),
      days: round1(Math.abs(delta) / baseRate),
    };
  }
  const offerRemedies = status.kind === "behind" && status.days > 2;

  if (eff === 0) {
    return {
      ...base,
      effectiveDays: 0,
      rate: remainingAtStart,
      todayQuotaPoints: isRestDay ? 0 : remainingAtStart,
      status,
      offerRemedies,
      targetDate,
      overdue: remainingAtStart > 0,
    };
  }

  const rate = remainingAtStart / eff;
  return {
    ...base,
    effectiveDays: eff,
    rate,
    todayQuotaPoints: isRestDay ? 0 : Math.ceil(rate - EPS),
    status,
    offerRemedies,
    targetDate,
    overdue: false,
  };
}
