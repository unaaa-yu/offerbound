import type { Page } from "@playwright/test";

import { devLogin, E2E_EMAIL, expect, setNow, test, updateProfile } from "./fixtures";

// Tuesday morning in Los Angeles; Sunday is the default rest day.
const NOW = "2026-12-08T17:00:00Z";

async function signIn(page: Page) {
  await setNow(page, NOW);
  await devLogin(page);
  await updateProfile(E2E_EMAIL, { hide_premium: false });
}

async function createNc150(page: Page, deadline = "2027-02-28") {
  await page.goto("/lists");
  await page.getByRole("link", { name: "Start with NeetCode 150" }).click();
  await expect(page.getByRole("radio", { name: "NeetCode 150" })).toBeChecked();
  await page.getByLabel("Deadline (optional)").fill(deadline);
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
}

const rowIds = (page: Page) =>
  page
    .getByTestId("list-item")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-problem-id")));

test("empty lists page offers NeetCode 150, which gets the golden quota", async ({ page }) => {
  await signIn(page);
  await createNc150(page);

  await expect(page.getByRole("heading", { name: "NeetCode 150" })).toBeVisible();
  await expect(page.getByTestId("quota-rate")).toHaveText("4.51 pts/day");
  await expect(page.getByTestId("effective-days")).toHaveText("65");
  await expect(page.getByText("On track")).toBeVisible();
  await expect(page.getByTestId("list-item")).toHaveCount(150);
  await expect(page.getByTestId("group-arrays-hashing").getByTestId("list-item")).toHaveCount(9);

  await page.goto("/lists");
  const card = page.getByTestId("list-card");
  await expect(card).toContainText("0 / 150 solved");
  await expect(card).toContainText("4.51 pts/day");
});

test("changing the deadline recomputes the quota", async ({ page }) => {
  await signIn(page);
  await createNc150(page);
  await page.getByLabel("Deadline", { exact: true }).fill("2027-01-31");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("effective-days")).toHaveText("41");
  await expect(page.getByText("8 pts", { exact: true })).toBeVisible();
});

test("drag reorder survives a reload", async ({ page }) => {
  await signIn(page);
  await createNc150(page);
  await page.getByRole("button", { name: "Flat order" }).click();
  const before = await rowIds(page);

  const handle = page.getByRole("button", { name: /^Drag / }).nth(2);
  const target = page.getByTestId("list-item").nth(0);
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y - 5, { steps: 5 });
  await page.mouse.move(to.x + 20, to.y + 4, { steps: 15 });
  await page.mouse.up();

  const expected = [before[2], before[0], before[1], ...before.slice(3)];
  await expect.poll(() => rowIds(page)).toEqual(expected);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.getByRole("button", { name: "Flat order" }).click();
  await expect.poll(() => rowIds(page)).toEqual(expected);
});

test("dragging into another pattern group moves the item there", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page);
  await createNc150(page);
  const groupIds = (slug: string) =>
    page
      .getByTestId(`group-${slug}`)
      .getByTestId("list-item")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-problem-id")));
  const source = await groupIds("two-pointers");
  const dest = await groupIds("arrays-hashing");

  const handle = page
    .getByTestId("group-two-pointers")
    .getByRole("button", { name: /^Drag / })
    .first();
  const target = page.getByTestId("group-arrays-hashing").getByTestId("list-item").nth(1);
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y - 5, { steps: 5 });
  await page.mouse.move(to.x + 20, to.y + 4, { steps: 20 });
  await page.mouse.up();

  const expectedDest = [dest[0], source[0], ...dest.slice(1)];
  await expect.poll(() => groupIds("arrays-hashing")).toEqual(expectedDest);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect.poll(() => groupIds("arrays-hashing")).toEqual(expectedDest);
  await expect.poll(() => groupIds("two-pointers")).toEqual(source.slice(1));
});

test("status changes persist and count toward progress", async ({ page }) => {
  await signIn(page);
  await createNc150(page);
  await page.getByLabel("Status of Contains Duplicate").selectOption("solved");
  await expect(page.getByText("Remaining").locator("..")).toContainText("292 / 293 pts");
  await page.reload();
  await expect(page.getByLabel("Status of Contains Duplicate")).toHaveValue("solved");
});

test("an empty list can be filled by search, without duplicates", async ({ page }) => {
  await signIn(page);
  await page.goto("/lists/new?preset=manual");
  await page.getByLabel("Name").fill("Warm-up");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page.getByText("This list is empty.")).toBeVisible();

  await page.getByRole("button", { name: "Add problems" }).click();
  await page.getByLabel("Search problems").fill("two sum");
  await page.getByRole("button", { name: "Add Two Sum", exact: true }).click();
  await expect(page.getByRole("button", { name: "Two Sum is in this list" })).toBeDisabled();
  await expect(page.getByTestId("list-item")).toHaveCount(1);
  await expect(page.getByTestId("list-item")).toContainText("Two Sum");
});
