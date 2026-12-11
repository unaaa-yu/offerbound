import { devLogin, expect, setNow, test } from "./fixtures";

test("logging a problem adds XP and starts a streak in the header", async ({ page }) => {
  await setNow(page, "2026-12-08T17:00:00Z");
  await devLogin(page);
  await page.goto("/lists/new?preset=neetcode150");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);

  await expect(page.getByTestId("xp")).toHaveText("0");
  await expect(page.getByTestId("streak")).toHaveText("0");
  await expect(page.getByTestId("level")).toHaveText("1");

  await page.locator("body").press("l");
  const dialog = page.getByRole("dialog", { name: "Log practice" });
  await page.keyboard.type("two sum");
  await expect(dialog.getByRole("option").first()).toContainText("Two Sum");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("combobox", { name: "Problem" })).toHaveValue("Two Sum");
  await expect(dialog.getByRole("radio", { name: /Solved alone/ })).toBeFocused();
  await page.keyboard.press("1");
  await expect(dialog.getByRole("radio", { name: /Solved alone/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();

  await expect(page.getByTestId("xp")).toHaveText("10");
  await expect(page.getByTestId("streak")).toHaveText("1");
});
