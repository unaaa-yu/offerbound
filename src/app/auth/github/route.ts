import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";
import { safeNextPath } from "@/server/auth/allowlist";
import { getAuthMode } from "@/server/auth/mode";
import { createSupabaseServerClient } from "@/server/auth/supabase";

export async function POST(request: NextRequest) {
  if (getAuthMode(env()) !== "supabase") return new NextResponse(null, { status: 404 });

  const form = await request.formData();
  const callback = new URL("/auth/callback", request.url);
  callback.searchParams.set("next", safeNextPath(String(form.get("next") ?? "")));

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: callback.toString() },
  });
  if (error || !data.url) {
    return NextResponse.redirect(new URL("/login?error=oauth", request.url), 303);
  }
  return NextResponse.redirect(data.url, 303);
}
