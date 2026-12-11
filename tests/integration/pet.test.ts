import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { pets, profiles } from "@/server/db/schema";
import { addDays, asLocalDate } from "@/server/domain/dates";
import { getPet } from "@/server/queries/pet";
import { getProgress } from "@/server/queries/progress";
import { feedPet } from "@/server/services/pet.service";
import * as practice from "@/server/services/practice.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
// Tuesday; Sunday is the default rest day.
const TODAY = asLocalDate("2026-12-08");
const NOON = 12;
const THREE_SUM = 15;
const TRAPPING_RAIN_WATER = 42;

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values({ id: A, email: "a@example.com" });
});

const pet = async (today = TODAY) =>
  getPet(db, A, today, NOON, (await getProgress(db, A, today)).xp);

const solve = (problemId: number) =>
  practice.logPractice(db, A, { problemId, outcome: "solved_alone", source: "quick" }, TODAY);

describe("pet", () => {
  it("is created on first read, happy and with no coins", async () => {
    expect(await pet()).toEqual({
      name: "Tuanzi",
      fullness: 80,
      mood: "happy",
      coins: 0,
      canFeed: false,
    });
  });

  it("gets hungry over working days", async () => {
    await pet();
    expect((await pet(addDays(TODAY, 2))).mood).toBe("hungry");
  });

  it("feeding spends coins and fills it up", async () => {
    await pet();
    await db.update(pets).set({ fullness: 40 }).where(eq(pets.userId, A));
    await solve(THREE_SUM);
    await solve(TRAPPING_RAIN_WATER);
    expect((await pet()).coins).toBe(50);

    expect(await feedPet(db, A, TODAY)).toEqual({ fullness: 75, coins: 20 });
    expect(await pet()).toMatchObject({ fullness: 75, mood: "happy", coins: 20, canFeed: false });
  });

  it("refuses to feed without enough coins and changes nothing", async () => {
    await pet();
    await expect(feedPet(db, A, TODAY)).rejects.toBeInstanceOf(AppError);
    const [row] = await db.select().from(pets).where(eq(pets.userId, A));
    expect(row).toMatchObject({ fullness: 80, coinsSpent: 0 });
  });
});
