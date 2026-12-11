import { addDays, weekday, type LocalDate } from "./dates";
import type { Difficulty } from "./quota";
import type { Outcome } from "./status";
const BASE_XP: Record<Difficulty, number> = { Easy: 10, Medium: 20, Hard: 30 };
const OUTCOME_SHARE: Record<Outcome, number> = {
  solved_alone: 1,
  with_hint: 0.7,
  saw_solution: 0.4,
  failed: 0.2,
};

export const QUOTA_BONUS_XP = 20;

export function xpForLog(outcome: Outcome, difficulty: Difficulty): number {
  return Math.round(BASE_XP[difficulty] * OUTCOME_SHARE[outcome]);
}

export type XpLog = {
  problemId: number;
  practicedOn: LocalDate;
  outcome: Outcome;
  difficulty: Difficulty;
};

/** Repeat logs of one problem on one day count once, at their best. */
export function totalXp(logs: readonly XpLog[], quotaHitDays: number): number {
  const best = new Map<string, number>();
  for (const l of logs) {
    const key = `${l.problemId}:${l.practicedOn}`;
    best.set(key, Math.max(best.get(key) ?? 0, xpForLog(l.outcome, l.difficulty)));
  }
  let sum = quotaHitDays * QUOTA_BONUS_XP;
  for (const v of best.values()) sum += v;
  return sum;
}

export function xpToNext(level: number): number {
  return 100 + 50 * (level - 1);
}

export type LevelInfo = { level: number; intoLevel: number; toNext: number };

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  let rest = xp;
  while (rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, intoLevel: rest, toNext: xpToNext(level) };
}

/** Consecutive practice days ending today, skipping rest days; an unlogged today doesn't break it. */
export function streak(
  practicedDays: ReadonlySet<string>,
  today: LocalDate,
  restWeekdays: readonly number[],
): number {
  if (practicedDays.size === 0) return 0;
  const first = [...practicedDays].reduce((a, b) => (a < b ? a : b));
  let count = 0;
  let day = practicedDays.has(today) ? today : addDays(today, -1);
  while (day >= first) {
    if (practicedDays.has(day)) count++;
    else if (!restWeekdays.includes(weekday(day))) break;
    day = addDays(day, -1);
  }
  return count;
}
