import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";
import { isAllowedEmail, safeNextPath } from "@/server/auth/allowlist";
import { getAuthMode } from "@/server/auth/mode";
import { ensureProfile, timezoneFromCookie, TZ_COOKIE } from "@/server/auth/profile";
import { createSupabaseServerClient } from "@/server/auth/supabase";
import { db } from "@/server/db/client";

export async function GET(request: NextRequest) {
  const e = env();
  if (getAuthMode(e) !== "supabase") return new NextResponse(null, { status: 404 });

  const code = request.nextUrl.searchParams.get("code");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const fail = (error: string) =>
    NextResponse.redirect(new URL(`/login?error=${error}`, request.url), 303);
  if (!code) return fail("oauth");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return fail("oauth");

  const { user } = data;
  if (!isAllowedEmail(user.email, e.ALLOWED_EMAILS)) {
    await supabase.auth.signOut();
    return fail("not_allowed");
  }

  await ensureProfile(db(), {
    id: user.id,
    email: user.email!,
    displayName: (user.user_metadata?.full_name as string | undefined) ?? null,
    timezone: timezoneFromCookie(request.cookies.get(TZ_COOKIE)?.value),
  });
  return NextResponse.redirect(new URL(next, request.url), 303);
}
