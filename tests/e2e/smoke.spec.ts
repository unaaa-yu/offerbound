import { devLogin, expect, setNow, test } from "./fixtures";

test("redirects a signed-out visitor from /today to /login", async ({ page }) => {
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login\?next=%2Ftoday$/);
  await expect(page.getByText("Sign in to plan today's prep.")).toBeVisible();
});

test("dev login lands on an empty Today page with the local date", async ({ page }) => {
  // 04:00 UTC on Dec 9 is still Dec 8 in Los Angeles (the browser's zone).
  await setNow(page, "2026-12-09T04:00:00Z");
  await devLogin(page);

  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByTestId("header-date")).toHaveText("Tuesday, December 8, 2026");
  await expect(page.getByText("America/Los_Angeles")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start with NeetCode 150" })).toBeVisible();
});

test.describe("browser in Asia/Shanghai", () => {
  test.use({ timezoneId: "Asia/Shanghai" });

  test("first sign-in stores the browser time zone", async ({ page }) => {
    // Same instant as above: already Dec 9 in Shanghai.
    await setNow(page, "2026-12-09T04:00:00Z");
    await devLogin(page);
    await expect(page.getByTestId("header-date")).toHaveText("Wednesday, December 9, 2026");
    await expect(page.getByText("Asia/Shanghai")).toBeVisible();
  });
});

test("rejects an email that is not on the allowlist", async ({ page }) => {
  await devLogin(page, "stranger@example.com");
  await expect(page).toHaveURL(/\/login\?error=not_allowed/);
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText(
    "This account is not on the allowlist.",
  );
});

test("sign out returns to login and protects /today again", async ({ page }) => {
  await devLogin(page);
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login\?next=%2Ftoday$/);
});

test("a tampered session cookie is rejected", async ({ page, context }) => {
  await context.addCookies([
    {
      name: "ob_dev_session",
      value: "eyJlbWFpbCI6ImUyZUBleGFtcGxlLmNvbSJ9.forged",
      url: "http://localhost:3100",
    },
  ]);
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login\?next=%2Ftoday$/);
});

test.describe("production build without E2E=1", () => {
  const prod = "http://localhost:3101";

  test("dev login route returns 404", async ({ request }) => {
    const res = await request.post(`${prod}/auth/dev-login`, {
      form: { email: "e2e@example.com" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(404);
  });

  test("login page offers GitHub only", async ({ page }) => {
    await page.goto(`${prod}/login`);
    await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
    await expect(page.getByLabel("Email (dev mode)")).toHaveCount(0);
  });
});
