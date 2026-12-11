import { count, eq } from "drizzle-orm";

import type { Conn } from "@/server/db/client";
import { practiceLogs, problems, quotaHits } from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { levelFor, streak, totalXp, type LevelInfo } from "@/server/domain/progress";
import { getPlanSettings } from "@/server/services/settings";

export type Progress = LevelInfo & { xp: number; streak: number };

export async function getProgress(db: Conn, userId: string, today: LocalDate): Promise<Progress> {
  const [settings, logs, [hits]] = await Promise.all([
    getPlanSettings(db, userId),
    db
      .select({
        problemId: practiceLogs.problemId,
        practicedOn: practiceLogs.practicedOn,
        outcome: practiceLogs.outcome,
        difficulty: problems.difficulty,
      })
      .from(practiceLogs)
      .innerJoin(problems, eq(problems.id, practiceLogs.problemId))
      .where(eq(practiceLogs.userId, userId)),
    db.select({ n: count() }).from(quotaHits).where(eq(quotaHits.userId, userId)),
  ]);
  const xp = totalXp(
    logs.map((l) => ({ ...l, practicedOn: l.practicedOn as LocalDate })),
    hits.n,
  );
  return {
    xp,
    ...levelFor(xp),
    streak: streak(new Set(logs.map((l) => l.practicedOn)), today, settings.restWeekdays),
  };
}
