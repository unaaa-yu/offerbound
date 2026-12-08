import { eq } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Conn } from "@/server/db/client";
import { profiles } from "@/server/db/schema";
import type { EstMinutes } from "@/server/db/schema/users";
import { UNIFORM_WEIGHTS, type Weights } from "@/server/domain/quota";

export type PlanSettings = {
  timezone: string;
  bufferDays: number;
  restWeekdays: number[];
  weightMode: "by_difficulty" | "uniform";
  difficultyWeights: Weights;
  hidePremium: boolean;
};

export async function getPlanSettings(db: Conn, userId: string): Promise<PlanSettings> {
  const [p] = await db
    .select({
      timezone: profiles.timezone,
      bufferDays: profiles.bufferDays,
      restWeekdays: profiles.restWeekdays,
      weightMode: profiles.weightMode,
      difficultyWeights: profiles.difficultyWeights,
      hidePremium: profiles.hidePremium,
    })
    .from(profiles)
    .where(eq(profiles.id, userId));
  if (!p) throw new AppError("NOT_FOUND", "Profile not found.");
  return p;
}

export function weightsFor(mode: PlanSettings["weightMode"], settings: PlanSettings): Weights {
  return mode === "uniform" ? UNIFORM_WEIGHTS : settings.difficultyWeights;
}

export async function getEstMinutes(db: Conn, userId: string): Promise<EstMinutes> {
  const [p] = await db
    .select({ estMinutes: profiles.estMinutes })
    .from(profiles)
    .where(eq(profiles.id, userId));
  if (!p) throw new AppError("NOT_FOUND", "Profile not found.");
  return p.estMinutes;
}
