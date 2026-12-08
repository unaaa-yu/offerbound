import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";
import { isAllowedEmail, safeNextPath } from "@/server/auth/allowlist";
import {
  DEV_SESSION_COOKIE,
  devCookieOptions,
  devProfileId,
  signDevSession,
} from "@/server/auth/dev";
import { getAuthMode } from "@/server/auth/mode";
import { ensureProfile, timezoneFromCookie, TZ_COOKIE } from "@/server/auth/profile";
import { db } from "@/server/db/client";

export async function POST(request: NextRequest) {
  const e = env();
  if (getAuthMode(e) !== "dev") return new NextResponse(null, { status: 404 });

  const form = await request.formData();
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const next = safeNextPath(String(form.get("next") ?? ""));

  if (!isAllowedEmail(email, e.ALLOWED_EMAILS)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "not_allowed");
    return NextResponse.redirect(url, 303);
  }

  await ensureProfile(db(), {
    id: devProfileId(email),
    email,
    timezone: timezoneFromCookie(request.cookies.get(TZ_COOKIE)?.value),
  });

  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(
    DEV_SESSION_COOKIE,
    signDevSession(email, e.DEV_AUTH_SECRET!, Date.now()),
    devCookieOptions(request.nextUrl.protocol === "https:"),
  );
  return response;
}
