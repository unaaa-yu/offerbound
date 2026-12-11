import { eq } from "drizzle-orm";

import type { Conn } from "@/server/db/client";
import { pets } from "@/server/db/schema";
import { weekday, type LocalDate } from "@/server/domain/dates";
import {
  coinBalance,
  currentFullness,
  FISH_COST,
  petMood,
  START_FULLNESS,
  type PetMood,
} from "@/server/domain/pet";
import { getPlanSettings } from "@/server/services/settings";

export type PetView = {
  name: string;
  fullness: number;
  mood: PetMood;
  coins: number;
  canFeed: boolean;
};

export async function ensurePet(db: Conn, userId: string, today: LocalDate) {
  await db
    .insert(pets)
    .values({ userId, fullness: START_FULLNESS, fullnessOn: today })
    .onConflictDoNothing();
}

export async function getPet(
  db: Conn,
  userId: string,
  today: LocalDate,
  localHour: number,
  xp: number,
): Promise<PetView> {
  await ensurePet(db, userId, today);
  const [[pet], settings] = await Promise.all([
    db.select().from(pets).where(eq(pets.userId, userId)),
    getPlanSettings(db, userId),
  ]);
  const rest = settings.restWeekdays;
  const fullness = currentFullness(pet.fullness, pet.fullnessOn as LocalDate, today, rest);
  const coins = coinBalance(xp, pet.coinsSpent);
  return {
    name: pet.name,
    fullness,
    mood: petMood(fullness, rest.includes(weekday(today)), localHour),
    coins,
    canFeed: coins >= FISH_COST && fullness < 100,
  };
}
