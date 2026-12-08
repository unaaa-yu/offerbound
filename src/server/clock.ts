import { cookies, headers } from "next/headers";

import { env } from "@/env";
import { isE2E } from "@/server/auth/mode";
import { todayIn, type LocalDate } from "@/server/domain/dates";

export const TEST_NOW_KEY = "x-test-now";

export function resolveNow(e2e: boolean, override: string | undefined, real: Date): Date {
  if (!e2e || !override) return real;
  const parsed = new Date(override);
  return Number.isNaN(parsed.getTime()) ? real : parsed;
}

export async function now(): Promise<Date> {
  const real = new Date();
  if (!isE2E(env())) return real;
  const override =
    (await headers()).get(TEST_NOW_KEY) ?? (await cookies()).get(TEST_NOW_KEY)?.value;
  return resolveNow(true, override, real);
}

export async function todayFor(timezone: string): Promise<LocalDate> {
  return todayIn(timezone, await now());
}
