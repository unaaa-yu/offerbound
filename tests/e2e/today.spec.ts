import type { Page } from "@playwright/test";

import { devLogin, E2E_EMAIL, expect, setNow, test, updateProfile } from "./fixtures";

const NOW = "2026-12-08T17:00:00Z";

async function setup(page: Page, deadline = "2027-02-28") {
  await setNow(page, NOW);
  await devLogin(page);
  await updateProfile(E2E_EMAIL, { hide_premium: false });
  await page.goto("/lists/new?preset=neetcode150");
  await page.getByLabel("Deadline (optional)").fill(deadline);
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
  const listUrl = page.url();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  return listUrl;
}

const rows = (page: Page) => page.getByTestId("task-row");
const titles = (page: Page) =>
  rows(page).evaluateAll((els) =>
    els.map((e) => e.querySelector("a, span.truncate")?.textContent?.replace(/^#\d+\s*/, "")),
  );

test("Today plans NeetCode 150's first day and shows the list status", async ({ page }) => {
  await setup(page);
  await expect(rows(page)).toHaveCount(4);
  expect(await titles(page)).toEqual([
    "Contains Duplicate",
    "Valid Anagram",
    "Two Sum",
    "Group Anagrams",
  ]);
  const status = page.getByTestId("list-status");
  await expect(status).toContainText("NeetCode 150");
  await expect(status).toContainText("4.51 pts/day");
  await expect(status).toContainText("On track");
  await expect(page.getByTestId("time-budget")).toHaveText("1h 35m planned of 3h");
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
});

test("completing a problem goes through QuickLog, writes back, and can be undone", async ({
  page,
}) => {
  const listUrl = await setup(page);
  await page.getByRole("checkbox", { name: "Complete Contains Duplicate" }).click();
  const dialog = page.getByRole("dialog", { name: "Complete task" });
  await expect(dialog.getByTestId("quicklog-problem")).toHaveText("#217 Contains Duplicate");
  await page.keyboard.press("2");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Undo Contains Duplicate" })).toBeChecked();
  await expect(page.getByTestId("done-count")).toHaveText("1 / 4 done");

  await page.goto(listUrl);
  await expect(page.getByLabel("Status of Contains Duplicate", { exact: true })).toHaveValue(
    "solved",
  );
  await page.goto("/log");
  await expect(page.getByTestId("log-row")).toHaveCount(1);

  await page.goto("/today");
  await page.getByRole("checkbox", { name: "Undo Contains Duplicate" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Complete Contains Duplicate" }),
  ).not.toBeChecked();
  // The checkbox flips optimistically; let the server action finish before leaving the page.
  await page.waitForLoadState("networkidle");
  await page.goto("/log");
  await expect(page.getByTestId("log-row")).toHaveCount(0);
});

test("an earlier deadline adds new problems to today right away", async ({ page }) => {
  const listUrl = await setup(page);
  await expect(rows(page)).toHaveCount(4);
  await page.goto(listUrl);
  await page.getByLabel("Deadline", { exact: true }).fill("2027-01-31");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("effective-days")).toHaveText("41");
  await page.goto("/today");
  await expect.poll(() => rows(page).count()).toBeGreaterThan(4);
});

test("dragging a task keeps its place after a reload", async ({ page }) => {
  await setup(page);
  const handle = page.getByRole("button", { name: "Drag Two Sum", exact: true });
  const target = rows(page).nth(0);
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y - 5, { steps: 5 });
  await page.mouse.move(to.x + 20, to.y + 4, { steps: 15 });
  await page.mouse.up();
  const expected = ["Two Sum", "Contains Duplicate", "Valid Anagram", "Group Anagrams"];
  await expect.poll(() => titles(page)).toEqual(expected);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect.poll(() => titles(page)).toEqual(expected);
});

test("custom tasks and hand-added problems appear once", async ({ page }) => {
  await setup(page);
  await page.getByLabel("New task").fill("Send 5 applications");
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByText("Added Send 5 applications")).toBeVisible();
  await page.getByRole("checkbox", { name: "Complete Send 5 applications" }).click();
  await expect(page.getByRole("checkbox", { name: "Undo Send 5 applications" })).toBeChecked();

  await page.getByRole("button", { name: "Add problem" }).click();
  await page.getByRole("combobox", { name: "Problem" }).fill("two sum");
  await expect(page.getByRole("option").first()).toContainText("Two Sum");
  await page.getByRole("combobox", { name: "Problem" }).press("Enter");
  await expect(page.getByText("Two Sum is already on today")).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
});

test("logging a planned problem with L ticks it off today", async ({ page }) => {
  await setup(page);
  await page.locator("body").press("l");
  await page.keyboard.type("valid anagram");
  await expect(page.getByRole("option").first()).toContainText("Valid Anagram");
  await page.keyboard.press("Enter");
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Undo Valid Anagram" })).toBeChecked();
});
