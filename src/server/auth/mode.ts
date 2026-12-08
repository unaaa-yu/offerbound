import type { Env } from "@/env";

export type AuthMode = "supabase" | "dev";

type ModeInput = Pick<Env, "AUTH_MODE" | "E2E" | "VERCEL" | "NODE_ENV">;

export function getAuthMode(e: ModeInput): AuthMode {
  if (e.VERCEL) return "supabase";
  if (e.AUTH_MODE !== "dev") return "supabase";
  return e.E2E === "1" || e.NODE_ENV === "development" ? "dev" : "supabase";
}

export function isE2E(e: Pick<Env, "E2E" | "VERCEL">): boolean {
  return e.E2E === "1" && !e.VERCEL;
}

export function assertSafeStartup(e: Pick<Env, "AUTH_MODE" | "VERCEL">): void {
  if (e.AUTH_MODE === "dev" && e.VERCEL) {
    throw new Error("AUTH_MODE=dev is not allowed on Vercel. Refusing to start.");
  }
}
