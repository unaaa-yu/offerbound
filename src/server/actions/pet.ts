"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { todayFor } from "@/server/clock";
import { db } from "@/server/db/client";
import { feedPet } from "@/server/services/pet.service";

import { action } from "./action";

export const feedPetAction = action(z.object({}), async (_input, user) => {
  const res = await feedPet(db(), user.id, await todayFor(user.timezone));
  revalidatePath("/", "layout");
  return res;
});
