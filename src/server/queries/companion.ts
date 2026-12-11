import { cache } from "react";

import { now } from "@/server/clock";
import { db } from "@/server/db/client";
import { localHour, todayIn } from "@/server/domain/dates";

import { getPet } from "./pet";
import { getProgress } from "./progress";

/** Progress and pet for the current request, shared by the layout and pages. */
export const loadCompanion = cache(async (userId: string, timezone: string) => {
  const at = await now();
  const today = todayIn(timezone, at);
  const progress = await getProgress(db(), userId, today);
  const pet = await getPet(db(), userId, today, localHour(timezone, at), progress.xp);
  return { today, progress, pet };
});
