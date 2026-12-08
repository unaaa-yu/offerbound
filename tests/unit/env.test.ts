import { describe, expect, it } from "vitest";

import { parseEnv } from "@/env";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  ALLOWED_EMAILS: "Me@Example.com, other@example.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
};

describe("parseEnv", () => {
  it("parses a valid supabase env and normalizes emails", () => {
    const e = parseEnv(base);
    expect(e.AUTH_MODE).toBe("supabase");
    expect(e.ALLOWED_EMAILS).toEqual(["me@example.com", "other@example.com"]);
  });

  it("treats empty strings as unset", () => {
    expect(parseEnv({ ...base, DIRECT_URL: "", E2E: "" }).DIRECT_URL).toBeUndefined();
  });

  it("names every missing variable", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*ALLOWED_EMAILS/);
  });

  it("requires supabase keys in supabase mode", () => {
    expect(() => parseEnv({ ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined })).toThrow(
      /NEXT_PUBLIC_SUPABASE_ANON_KEY is required/,
    );
  });

  it("requires a 32-byte secret in dev mode", () => {
    const dev = { DATABASE_URL: base.DATABASE_URL, ALLOWED_EMAILS: "a@b.co", AUTH_MODE: "dev" };
    expect(() => parseEnv({ ...dev, DEV_AUTH_SECRET: "short" })).toThrow(/DEV_AUTH_SECRET/);
    expect(parseEnv({ ...dev, DEV_AUTH_SECRET: "x".repeat(32) }).AUTH_MODE).toBe("dev");
  });

  it("rejects an empty or invalid allowlist", () => {
    expect(() => parseEnv({ ...base, ALLOWED_EMAILS: " , " })).toThrow(/ALLOWED_EMAILS/);
    expect(() => parseEnv({ ...base, ALLOWED_EMAILS: "not-an-email" })).toThrow(/ALLOWED_EMAILS/);
  });
});
