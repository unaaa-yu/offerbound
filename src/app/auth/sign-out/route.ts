import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";
import { DEV_SESSION_COOKIE } from "@/server/auth/dev";
import { getAuthMode } from "@/server/auth/mode";
import { createSupabaseServerClient } from "@/server/auth/supabase";

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  if (getAuthMode(env()) === "dev") {
    response.cookies.delete(DEV_SESSION_COOKIE);
  } else {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  return response;
}
