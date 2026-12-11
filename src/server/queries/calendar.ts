import { and, eq, gte, lte, sql } from "drizzle-orm";

import type { Conn } from "@/server/db/client";
import { dailyPlans, taskItems } from "@/server/db/schema";
import { addDays, eachDay, isLocalDate, type LocalDate } from "@/server/domain/dates";

export type CalendarDay = {
  date: LocalDate;
  inMonth: boolean;
  done: number;
  total: number;
  hasReflection: boolean;
  mood: number | null;
};

export type CalendarMonth = {
  month: string;
  prev: string;
  next: string;
  /** Monday-first weeks covering the whole month. */
  weeks: CalendarDay[][];
};

export function isMonth(s: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthDays(month: string) {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01` as LocalDate, -1);
  if (!isLocalDate(first)) throw new Error(`Bad month ${month}`);
  const mondayOffset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -mondayOffset);
  const sundayOffset = (7 - new Date(`${last}T00:00:00Z`).getUTCDay()) % 7;
  return { first, last, start, end: addDays(last, sundayOffset) };
}

export async function getCalendarMonth(
  db: Conn,
  userId: string,
  month: string,
): Promise<CalendarMonth> {
  const { first, last, start, end } = monthDays(month);
  const rows = await db
    .select({
      date: dailyPlans.planDate,
      reflection: dailyPlans.reflection,
      mood: dailyPlans.mood,
      done: sql<number>`count(${taskItems.id}) filter (where ${taskItems.status} = 'done')::int`,
      total: sql<number>`count(${taskItems.id}) filter (where ${taskItems.status} in ('todo', 'done'))::int`,
    })
    .from(dailyPlans)
    .leftJoin(taskItems, eq(taskItems.dailyPlanId, dailyPlans.id))
    .where(
      and(
        eq(dailyPlans.userId, userId),
        gte(dailyPlans.planDate, start),
        lte(dailyPlans.planDate, end),
      ),
    )
    .groupBy(dailyPlans.id);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const days = eachDay(start, end).map((date): CalendarDay => {
    const r = byDate.get(date);
    return {
      date,
      inMonth: date >= first && date <= last,
      done: r?.done ?? 0,
      total: r?.total ?? 0,
      hasReflection: Boolean(r?.reflection),
      mood: r?.mood ?? null,
    };
  });
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return { month, prev: shiftMonth(month, -1), next: shiftMonth(month, 1), weeks };
}
