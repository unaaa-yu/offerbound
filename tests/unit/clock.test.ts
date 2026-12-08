import { afterEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  header: undefined as string | undefined,
  cookie: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(store.header ? { "x-test-now": store.header } : {}),
  cookies: async () => ({
    get: (name: string) =>
      name === "x-test-now" && store.cookie ? { value: store.cookie } : undefined,
  }),
}));

const baseEnv = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  ALLOWED_EMAILS: "a@b.co",
  AUTH_MODE: "dev",
  DEV_AUTH_SECRET: "x".repeat(32),
};

async function loadClock(extra: Record<string, string>) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [k, v] of Object.entries({ ...baseEnv, ...extra })) vi.stubEnv(k, v);
  return import("@/server/clock");
}

afterEach(() => {
  store.header = undefined;
  store.cookie = undefined;
  vi.unstubAllEnvs();
});

describe("resolveNow", () => {
  const real = new Date("2026-12-08T12:00:00Z");

  it("ignores the override outside E2E", async () => {
    const { resolveNow } = await loadClock({});
    expect(resolveNow(false, "2027-01-01T00:00:00Z", real)).toBe(real);
  });

  it("uses a valid override in E2E and ignores garbage", async () => {
    const { resolveNow } = await loadClock({});
    expect(resolveNow(true, "2027-01-01T00:00:00Z", real).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
    expect(resolveNow(true, "garbage", real)).toBe(real);
  });
});

describe("now", () => {
  it("ignores x-test-now when E2E is not set", async () => {
    store.header = "2000-01-01T00:00:00Z";
    const { now } = await loadClock({});
    expect((await now()).getUTCFullYear()).not.toBe(2000);
  });

  it("ignores x-test-now on Vercel even with E2E=1", async () => {
    store.header = "2000-01-01T00:00:00Z";
    const { now } = await loadClock({
      E2E: "1",
      VERCEL: "1",
      AUTH_MODE: "supabase",
      NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "k",
    });
    expect((await now()).getUTCFullYear()).not.toBe(2000);
  });

  it("reads the header, then the cookie, in E2E mode", async () => {
    const { now } = await loadClock({ E2E: "1" });
    store.cookie = "2027-02-01T00:00:00Z";
    expect((await now()).toISOString()).toBe("2027-02-01T00:00:00.000Z");
    store.header = "2027-03-01T00:00:00Z";
    expect((await now()).toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });
});
