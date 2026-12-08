import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { env } from "@/env";
import { safeNextPath } from "@/server/auth/allowlist";
import { getAuthMode } from "@/server/auth/mode";
import { getSessionUser } from "@/server/auth/session";

import { TimezoneCookie } from "./tz-cookie";

const ERRORS: Record<string, string> = {
  not_allowed: "This account is not on the allowlist.",
  oauth: "Sign-in failed. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;

  if (!error && (await getSessionUser())) redirect(next);
  const mode = getAuthMode(env());

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <TimezoneCookie />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Offerbound</CardTitle>
          <CardDescription>Sign in to plan today&apos;s prep.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {mode === "dev" ? (
            <form action="/auth/dev-login" method="post" className="flex flex-col gap-3">
              <input type="hidden" name="next" value={next} />
              <Label htmlFor="email">Email (dev mode)</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" />
              <Button type="submit">Sign in</Button>
            </form>
          ) : (
            <form action="/auth/github" method="post">
              <input type="hidden" name="next" value={next} />
              <Button type="submit" className="w-full">
                Continue with GitHub
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
