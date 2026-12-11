"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { convertXp, feedPet } from "@/server/services/pet.service";

import { action } from "./action";

export const feedPetAction = action(z.object({}), async (_input, user) => {
  const res = await feedPet(db(), user.id, await todayFor(user.timezone));
  revalidatePath("/", "layout");
  return res;
});

export const convertXpAction = action(
  z.object({ amount: z.number().int().min(1).max(100_000) }),
  async ({ amount }, user) => {
    const res = await convertXp(db(), user.id, await todayFor(user.timezone), amount);
    revalidatePath("/", "layout");
    return res;
  },
);
