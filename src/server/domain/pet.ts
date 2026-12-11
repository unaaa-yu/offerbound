import { addDays, weekday, type LocalDate } from "./dates";

export const START_FULLNESS = 80;
export const DAILY_HUNGER = 17;
export const FISH_COST = 30;
export const FISH_FULLNESS = 35;
export const LEVEL_UP_COINS = 30;

export type PetMood = "happy" | "hungry" | "sad" | "sleep";

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** Fullness after losing DAILY_HUNGER for each non-rest day after `since`, up to and including `today`. */
export function currentFullness(
  stored: number,
  since: LocalDate,
  today: LocalDate,
  restWeekdays: readonly number[],
): number {
  let hungryDays = 0;
  for (let d = addDays(since, 1); d <= today; d = addDays(d, 1)) {
    if (!restWeekdays.includes(weekday(d))) hungryDays++;
    if (hungryDays * DAILY_HUNGER >= stored) break;
  }
  return clamp(stored - hungryDays * DAILY_HUNGER);
}

export function fed(fullness: number): number {
  return clamp(fullness + FISH_FULLNESS);
}

/** Coins from converted XP plus a bonus for every level reached above Lv.1. */
export function coinBalance(converted: number, level: number, spent: number): number {
  return Math.max(0, converted + (level - 1) * LEVEL_UP_COINS - spent);
}

export function petMood(fullness: number, isRestDay: boolean, localHour: number): PetMood {
  if (isRestDay || localHour >= 23 || localHour < 7) return "sleep";
  if (fullness >= 60) return "happy";
  if (fullness >= 30) return "hungry";
  return "sad";
}

export const MOOD_LINES: Record<Exclude<PetMood, "happy">, string> = {
  hungry: "My tummy's rumbling… one problem for a fish?",
  sad: "You've been gone for days! Feed me?",
  sleep: "Zzz… nap time.",
};
