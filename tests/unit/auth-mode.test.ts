import { describe, expect, it } from "vitest";

import { assertSafeStartup, getAuthMode, isE2E } from "@/server/auth/mode";

describe("getAuthMode", () => {
  it("defaults to supabase", () => {
    expect(getAuthMode({ AUTH_MODE: "supabase", NODE_ENV: "development" })).toBe("supabase");
  });

  it("allows dev mode under next dev or E2E=1", () => {
    expect(getAuthMode({ AUTH_MODE: "dev", NODE_ENV: "development" })).toBe("dev");
    expect(getAuthMode({ AUTH_MODE: "dev", NODE_ENV: "production", E2E: "1" })).toBe("dev");
  });

  it("refuses dev mode in a production build without E2E", () => {
    expect(getAuthMode({ AUTH_MODE: "dev", NODE_ENV: "production" })).toBe("supabase");
  });

  it("always uses supabase on Vercel", () => {
    expect(getAuthMode({ AUTH_MODE: "dev", NODE_ENV: "development", E2E: "1", VERCEL: "1" })).toBe(
      "supabase",
    );
    expect(isE2E({ E2E: "1", VERCEL: "1" })).toBe(false);
  });
});

describe("assertSafeStartup", () => {
  it("throws when AUTH_MODE=dev on Vercel", () => {
    expect(() => assertSafeStartup({ AUTH_MODE: "dev", VERCEL: "1" })).toThrow(/Refusing to start/);
  });

  it("passes otherwise", () => {
    expect(() => assertSafeStartup({ AUTH_MODE: "dev" })).not.toThrow();
    expect(() => assertSafeStartup({ AUTH_MODE: "supabase", VERCEL: "1" })).not.toThrow();
  });
});
