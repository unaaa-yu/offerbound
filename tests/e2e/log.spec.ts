import type { Page } from "@playwright/test";

import { devLogin, E2E_EMAIL, expect, setNow, test, updateProfile } from "./fixtures";

const NOW = "2026-12-08T17:00:00Z";

async function signInWithNc150(page: Page) {
  await setNow(page, NOW);
  await devLogin(page);
  await updateProfile(E2E_EMAIL, { hide_premium: false });
  await page.goto("/lists/new?preset=neetcode150");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
}

const status = (page: Page, title: string) =>
  page.getByLabel(`Status of ${title}`, { exact: true });

test("QuickLog works from the keyboard alone and updates the list", async ({ page }) => {
  await signInWithNc150(page);
  const listUrl = page.url();
  await expect(status(page, "Two Sum")).toHaveValue("not_started");

  await page.locator("body").press("l");
  const dialog = page.getByRole("dialog", { name: "Log practice" });
  await expect(dialog).toBeVisible();
  const combo = dialog.getByRole("combobox", { name: "Problem" });
  await expect(combo).toBeFocused();
  await page.keyboard.type("two sum");
  await expect(dialog.getByRole("option").first()).toContainText("Two Sum");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(combo).toHaveValue("Two Sum");
  await expect(dialog.getByLabel("Minutes")).toHaveValue("20");
  await page.keyboard.press("2");
  await expect(dialog.getByRole("radio", { name: /With hint/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Logged Two Sum: With hint")).toBeVisible();

  await expect(status(page, "Two Sum")).toHaveValue("solved");

  await page.getByRole("link", { name: "Log", exact: true }).click();
  const row = page.getByTestId("log-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Two Sum");
  await expect(row).toContainText("With hint");
  await expect(row).toContainText("Arrays & Hashing");

  await row.getByRole("button", { name: /^Delete log/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("log-row")).toHaveCount(0);

  await page.goto(listUrl);
  await expect(status(page, "Two Sum")).toHaveValue("not_started");
});

test("the L shortcut stays quiet while typing", async ({ page }) => {
  await signInWithNc150(page);
  await page.getByRole("button", { name: "Add problems" }).click();
  await page.getByLabel("Search problems").fill("l");
  await expect(page.getByRole("dialog", { name: "Log practice" })).toHaveCount(0);
});

test("logging from a list row is prefilled; logs can be edited and filtered", async ({ page }) => {
  await signInWithNc150(page);
  await page.getByRole("button", { name: "Log practice for Valid Anagram" }).click();
  const dialog = page.getByRole("dialog", { name: "Log practice" });
  await expect(dialog.getByRole("combobox", { name: "Problem" })).toHaveValue("Valid Anagram");
  await dialog.getByRole("radio", { name: /Failed/ }).click();
  await dialog.getByRole("button", { name: "Missed edge cases" }).click();
  await dialog.getByRole("button", { name: "Log", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(status(page, "Valid Anagram")).toHaveValue("attempted");

  await page.getByRole("button", { name: "Log practice for Contains Duplicate" }).click();
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();

  await page.goto("/log");
  await expect(page.getByTestId("log-row")).toHaveCount(2);
  await page.getByLabel("Outcome").selectOption("failed");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/outcome=failed/);
  await expect(page.getByTestId("log-row")).toHaveCount(1);
  await expect(page.getByTestId("log-row")).toContainText("Missed edge cases");

  await page.getByRole("button", { name: /^Edit log for Valid Anagram/ }).click();
  const edit = page.getByRole("dialog", { name: "Edit log" });
  await edit.getByRole("radio", { name: /Solved alone/ }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByTestId("log-row")).toHaveCount(0);

  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page.getByTestId("log-row").first()).toContainText("Solved alone");
});

test("custom 'What went wrong' tags can be added, filtered by and renamed", async ({ page }) => {
  await signInWithNc150(page);
  await page.getByRole("button", { name: "Log practice for Two Sum", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Log practice" });
  await dialog.getByRole("radio", { name: /Failed/ }).click();
  await dialog.getByRole("button", { name: "+ Custom" }).click();
  await dialog.getByLabel("New tag name").fill("Forgot to sort");
  await dialog.getByLabel("New tag name").press("Enter");
  const chip = dialog.getByRole("button", { name: "Forgot to sort" });
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Log", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Log practice for Valid Anagram" }).click();
  await expect(dialog.getByRole("button", { name: "Forgot to sort" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.keyboard.press("2");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();

  await page.goto("/log");
  await expect(page.getByTestId("log-row")).toHaveCount(2);
  await page.getByLabel("What went wrong").selectOption({ label: "Forgot to sort" });
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("log-row")).toHaveCount(1);
  await expect(page.getByTestId("log-row")).toContainText("Two Sum");
  await expect(page.getByTestId("log-row")).toContainText("Forgot to sort");

  await page.getByRole("button", { name: "Custom tags" }).click();
  const manage = page.getByRole("dialog", { name: "Custom tags" });
  await manage.getByLabel("Name of tag Forgot to sort").fill("Sorting");
  await manage.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Tag renamed")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("log-row")).toContainText("Sorting");
});
