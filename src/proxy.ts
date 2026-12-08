import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";
import { isAllowedEmail } from "@/server/auth/allowlist";
import { DEV_SESSION_COOKIE, verifyDevSession } from "@/server/auth/dev";
import { getAuthMode } from "@/server/auth/mode";

const PUBLIC_PATHS = ["/login", "/auth/"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p));
}

async function supabaseSession(request: NextRequest) {
  const e = env();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    e.NEXT_PUBLIC_SUPABASE_URL!,
    e.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
          for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email;
  return { email: typeof email === "string" ? email : null, response };
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next({ request });

  const e = env();
  const { email, response } =
    getAuthMode(e) === "dev"
      ? {
          email: verifyDevSession(
            request.cookies.get(DEV_SESSION_COOKIE)?.value,
            e.DEV_AUTH_SECRET!,
            Date.now(),
          ),
          response: NextResponse.next({ request }),
        }
      : await supabaseSession(request);

  if (isAllowedEmail(email, e.ALLOWED_EMAILS)) return response;

  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  if (email) login.searchParams.set("error", "not_allowed");
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
