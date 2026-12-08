import { defineConfig, devices } from "@playwright/test";

const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/offerbound_e2e";

const E2E_EMAIL = "e2e@example.com";
const E2E_PORT = 3100;
const PROD_PORT = 3101;

const common = {
  DATABASE_URL,
  ALLOWED_EMAILS: E2E_EMAIL,
  AUTH_MODE: "dev",
  DEV_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0001",
  NEXT_PUBLIC_SUPABASE_URL: "https://placeholder.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "placeholder",
};

// Run `pnpm build` first; pnpm test:e2e does that.
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: "off",
    timezoneId: "America/Los_Angeles",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `pnpm exec next start -p ${E2E_PORT}`,
      port: E2E_PORT,
      env: { ...common, E2E: "1" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // Same build without E2E=1: dev login must be unreachable.
      command: `pnpm exec next start -p ${PROD_PORT}`,
      port: PROD_PORT,
      env: common,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
