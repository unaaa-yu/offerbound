import type { Page } from "@playwright/test";

import { devLogin, E2E_EMAIL, expect, setNow, test, updateProfile } from "./fixtures";

const at = (date: string) => `${date}T17:00:00Z`;

async function goToDay(page: Page, date: string) {
  await setNow(page, at(date));
  await page.goto("/today");
}

async function addTask(page: Page, title: string) {
  await page.getByLabel("New task").fill(title);
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByTestId("task-row").filter({ hasText: title })).toBeVisible();
}

const row = (page: Page, title: string) => page.getByTestId("task-row").filter({ hasText: title });

test("tasks carry over, and after three days ask to keep, reschedule or drop", async ({ page }) => {
  await setNow(page, at("2026-12-08"));
  await devLogin(page);
  for (const t of ["Keep me", "Move me", "Drop me"]) await addTask(page, t);

  await goToDay(page, "2026-12-09");
  await expect(row(page, "Keep me")).toContainText("carried ×1");
  await expect(page.getByTestId("carried-prompt")).toHaveCount(0);

  await goToDay(page, "2026-12-10");
  await goToDay(page, "2026-12-11");
  const prompts = page.getByTestId("carried-prompt");
  await expect(prompts).toHaveCount(3);

  await prompts.filter({ hasText: "Keep me" }).getByRole("button", { name: "Keep" }).click();
  await expect(prompts).toHaveCount(2);
  await expect(row(page, "Keep me")).toHaveAttribute("data-status", "todo");
  await expect(row(page, "Keep me")).not.toContainText("carried");

  await prompts.filter({ hasText: "Drop me" }).getByRole("button", { name: "Drop" }).click();
  await expect(prompts).toHaveCount(1);
  await expect(row(page, "Drop me")).toHaveAttribute("data-status", "skipped");

  await prompts.getByRole("button", { name: "Reschedule" }).click();
  await page.getByLabel("New day for Move me").fill("2026-12-15");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(prompts).toHaveCount(0);
  await expect(row(page, "Move me")).toHaveCount(0);

  await goToDay(page, "2026-12-15");
  await expect(row(page, "Move me")).toBeVisible();
  await expect(row(page, "Move me")).not.toContainText("carried");
});

test("Sunday is a rest day and Pull 1 more adds the next problem", async ({ page }) => {
  await setNow(page, at("2026-12-13"));
  await devLogin(page);
  await updateProfile(E2E_EMAIL, { hide_premium: false });
  await page.goto("/lists/new?preset=neetcode150");
  await page.getByLabel("Deadline (optional)").fill("2027-02-28");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
  await page.goto("/today");

  await expect(page.getByTestId("rest-day")).toBeVisible();
  await expect(page.getByTestId("task-row")).toHaveCount(0);
  await page.getByTestId("rest-day").getByRole("button", { name: "Pull 1 more" }).click();
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await expect(row(page, "Contains Duplicate")).toBeVisible();
});

test("all done shows a bonus prompt; lists without a deadline say so", async ({ page }) => {
  await setNow(page, at("2026-12-08"));
  await devLogin(page);
  await addTask(page, "Read DDIA ch. 5");
  await page.getByRole("checkbox", { name: "Complete Read DDIA ch. 5" }).click();
  await expect(page.getByTestId("all-done")).toBeVisible();

  await page.goto("/lists/new?preset=neetcode150");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
  await page.goto("/today");
  await expect(page.getByText("None of your lists has a deadline yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Set a deadline", exact: true })).toBeVisible();
});

test("reflection is saved and the calendar opens past days", async ({ page }) => {
  await setNow(page, at("2026-12-08"));
  await devLogin(page);
  await addTask(page, "Mock interview");
  await page.getByRole("checkbox", { name: "Complete Mock interview" }).click();
  await expect(page.getByTestId("done-count")).toHaveText("1 / 1 done");
  await page.getByRole("radio", { name: "Good" }).click();
  await page.getByLabel("Reflection", { exact: true }).fill("Sliding window finally clicked.");
  await page.getByRole("button", { name: "Save reflection" }).click();
  await expect(page.getByText("Reflection saved")).toBeVisible();

  await goToDay(page, "2026-12-09");
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await page.getByRole("link", { name: "2026-12-08: 1 of 1 done, reflection written" }).click();
  await expect(page).toHaveURL(/\/today\/2026-12-08$/);
  await expect(page.getByLabel("Reflection", { exact: true })).toHaveValue(
    "Sliding window finally clicked.",
  );
  await expect(page.getByRole("radio", { name: "Good" })).toHaveAttribute("aria-checked", "true");

  // Yesterday's completion can still be undone.
  await page.getByRole("checkbox", { name: "Undo Mock interview" }).click();
  await expect(page.getByTestId("done-count")).toHaveText("0 / 1 done");
});
