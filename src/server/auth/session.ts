import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { env } from "@/env";
import { db } from "@/server/db/client";
import { profiles } from "@/server/db/schema";

import { isAllowedEmail } from "./allowlist";
import { DEV_SESSION_COOKIE, devProfileId, verifyDevSession } from "./dev";
import { getAuthMode } from "./mode";
import { createSupabaseServerClient } from "./supabase";

export type SessionUser = {
  id: string;
  email: string;
  timezone: string;
};

async function resolveIdentity(): Promise<{ id: string; email: string } | null> {
  const e = env();
  if (getAuthMode(e) === "dev") {
    const token = (await cookies()).get(DEV_SESSION_COOKIE)?.value;
    const email = verifyDevSession(token, e.DEV_AUTH_SECRET!, Date.now());
    return email ? { id: devProfileId(email), email } : null;
  }
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub || typeof claims.email !== "string") return null;
  return { id: claims.sub, email: claims.email };
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  await connection();
  const identity = await resolveIdentity();
  if (!identity || !isAllowedEmail(identity.email, env().ALLOWED_EMAILS)) return null;
  const [profile] = await db()
    .select({ id: profiles.id, email: profiles.email, timezone: profiles.timezone })
    .from(profiles)
    .where(eq(profiles.id, identity.id));
  return profile ?? null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
