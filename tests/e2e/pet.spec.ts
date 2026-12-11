import type { Page } from "@playwright/test";

import { devLogin, expect, setNow, test } from "./fixtures";

async function logSolved(page: Page, query: string, title: string) {
  await page.locator("body").press("l");
  const dialog = page.getByRole("dialog", { name: "Log practice" });
  await page.keyboard.type(query);
  await expect(dialog.getByRole("option").first()).toContainText(title);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("combobox", { name: "Problem" })).toHaveValue(title);
  await expect(dialog.getByRole("radio", { name: /Solved alone/ })).toBeFocused();
  await page.keyboard.press("1");
  await expect(dialog.getByRole("radio", { name: /Solved alone/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

test("XP converted to coins feeds Tuanzi on the Today page", async ({ page }) => {
  // 9 AM Tuesday in Los Angeles.
  await setNow(page, "2026-12-08T17:00:00Z");
  await devLogin(page);

  const feed = page.getByRole("button", { name: /Feed a fish/ });
  await expect(page.getByTestId("pet-mood")).toHaveText("Happy");
  await expect(page.getByTestId("pet-fullness")).toHaveText("80 / 100");
  await expect(feed).toBeDisabled();

  await logSolved(page, "two sum", "Two Sum");
  await logSolved(page, "3sum", "3Sum");
  await expect(page.getByTestId("pet-coins")).toHaveText("0");

  await page.getByRole("button", { name: /Convert XP/ }).click();
  const dialog = page.getByRole("dialog", { name: "Convert XP to coins" });
  await expect(dialog.getByLabel("XP to convert")).toHaveValue("30");
  await dialog.getByRole("button", { name: "Convert 30 XP" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("pet-coins")).toHaveText("30");
  await expect(page.getByTestId("xp")).toHaveText("0");
  await expect(page.getByTestId("level")).toHaveText("1");

  await feed.click();
  await expect(page.getByTestId("pet-fullness")).toHaveText("100 / 100");
  await expect(page.getByTestId("pet-coins")).toHaveText("0");
  await expect(page.getByTestId("coins")).toHaveText("0");
});
