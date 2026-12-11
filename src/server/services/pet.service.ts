import { eq } from "drizzle-orm";

import { AppError } from "@/lib/result";
import type { Db } from "@/server/db/client";
import { pets } from "@/server/db/schema";
import type { LocalDate } from "@/server/domain/dates";
import { coinBalance, currentFullness, fed, FISH_COST } from "@/server/domain/pet";
import { ensurePet } from "@/server/queries/pet";
import { getProgress } from "@/server/queries/progress";

import { getPlanSettings } from "./settings";

export async function feedPet(db: Db, userId: string, today: LocalDate) {
  return db.transaction(async (tx) => {
    await ensurePet(tx, userId, today);
    const [pet] = await tx.select().from(pets).where(eq(pets.userId, userId)).for("update");
    const [settings, progress] = await Promise.all([
      getPlanSettings(tx, userId),
      getProgress(tx, userId, today),
    ]);
    const fullness = currentFullness(
      pet.fullness,
      pet.fullnessOn as LocalDate,
      today,
      settings.restWeekdays,
    );
    if (coinBalance(progress.xp, pet.coinsSpent) < FISH_COST) {
      throw new AppError("CONFLICT", `Not enough coins. A fish costs ${FISH_COST}.`);
    }
    if (fullness >= 100) throw new AppError("CONFLICT", "Tuanzi is already full.");
    const [row] = await tx
      .update(pets)
      .set({ fullness: fed(fullness), fullnessOn: today, coinsSpent: pet.coinsSpent + FISH_COST })
      .where(eq(pets.userId, userId))
      .returning();
    return { fullness: row.fullness, coins: coinBalance(progress.xp, row.coinsSpent) };
  });
}
