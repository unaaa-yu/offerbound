import { and, eq } from "drizzle-orm";

import type { Conn, Db } from "@/server/db/client";
import { dailyPlans, problems, taskItems } from "@/server/db/schema";
import { weekday, type LocalDate } from "@/server/domain/dates";
import { comparePositions } from "@/server/domain/ordering";
import type { Difficulty } from "@/server/domain/quota";
import { ensureDailyPlan } from "@/server/services/daily-plan.service";
import { getPlanSettings } from "@/server/services/settings";

import { getListsOverview, type ListSummary } from "./lists";

export type TaskView = {
  id: string;
  kind: (typeof taskItems.$inferSelect)["kind"];
  title: string;
  subGoal: string | null;
  estMinutes: number;
  groupLabel: string;
  position: string;
  status: (typeof taskItems.$inferSelect)["status"];
  source: (typeof taskItems.$inferSelect)["source"];
  pinned: boolean;
  carryCount: number;
  listId: string | null;
  problem: {
    id: number;
    title: string;
    difficulty: Difficulty;
    url: string;
    patternSlug: string | null;
  } | null;
};

export type DayView = {
  date: LocalDate;
  plan: {
    id: string;
    availableMinutes: number;
    reflection: string | null;
    mood: number | null;
  } | null;
  tasks: TaskView[];
  totals: {
    estMinutes: number;
    available: number;
    overloaded: boolean;
    done: number;
    total: number;
  };
  lists: ListSummary[];
  isRestDay: boolean;
};

/**
 * A day as it stands, without generating anything. Past days keep tasks that moved on to a
 * later day, since they were still planned that day.
 */
export async function getDay(
  db: Conn,
  userId: string,
  date: LocalDate,
  { past = false }: { past?: boolean } = {},
): Promise<DayView> {
  const settings = await getPlanSettings(db, userId);
  const [plan] = await db
    .select()
    .from(dailyPlans)
    .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.planDate, date)));
  const rows = plan
    ? await db
        .select({
          task: taskItems,
          problemTitle: problems.title,
          difficulty: problems.difficulty,
          url: problems.url,
          patternSlug: problems.patternSlug,
        })
        .from(taskItems)
        .leftJoin(problems, eq(problems.id, taskItems.problemId))
        .where(eq(taskItems.dailyPlanId, plan.id))
    : [];
  const tasks: TaskView[] = rows
    .filter((r) => past || r.task.status !== "carried")
    .sort((a, b) => comparePositions(a.task.position, b.task.position))
    .map(({ task: t, ...p }) => ({
      id: t.id,
      kind: t.kind,
      title: t.title,
      subGoal: t.subGoal,
      estMinutes: t.estMinutes,
      groupLabel: t.groupLabel ?? "Other",
      position: t.position,
      status: t.status,
      source: t.source,
      pinned: t.pinned,
      carryCount: t.carryCount,
      listId: t.listId,
      problem:
        t.problemId !== null && p.problemTitle && p.difficulty && p.url
          ? {
              id: t.problemId,
              title: p.problemTitle,
              difficulty: p.difficulty,
              url: p.url,
              patternSlug: p.patternSlug,
            }
          : null,
    }));
  const counted = tasks.filter((t) => t.status !== "skipped");
  const estMinutes = counted.reduce((s, t) => s + t.estMinutes, 0);
  const available = plan?.availableMinutes ?? 0;
  const lists = (await getListsOverview(db, userId, date)).filter((l) => l.isActive && !l.archived);
  return {
    date,
    plan: plan
      ? {
          id: plan.id,
          availableMinutes: plan.availableMinutes,
          reflection: plan.reflection,
          mood: plan.mood,
        }
      : null,
    tasks,
    totals: {
      estMinutes,
      available,
      overloaded: plan !== undefined && estMinutes > available,
      done: counted.filter((t) => t.status === "done").length,
      total: counted.length,
    },
    lists,
    isRestDay: settings.restWeekdays.includes(weekday(date)),
  };
}

export async function getToday(db: Db, userId: string, today: LocalDate): Promise<DayView> {
  await ensureDailyPlan(db, userId, today);
  return getDay(db, userId, today);
}
