import { expect, test } from "@playwright/test";
import { playUntilResults, prepare } from "./helpers";

test("two players draft a full pass-and-play game on one device", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await page
    .getByRole("link", { name: /Budget Draft/ })
    .first()
    .click();
  await page.getByRole("link", { name: /Pass & Play/ }).click();
  await page.getByText("Fast Food Items").click();
  await expect(page).toHaveURL(/\/budget-draft\/new\/local\/fast-food$/);

  await page.getByRole("textbox", { name: "Player 1 name" }).fill("Asha");
  await page.getByRole("textbox", { name: "Player 2 name" }).fill("Ben");
  await page.getByRole("button", { name: "Start draft" }).click();

  await expect(page).toHaveURL(/\/budget-draft\/play$/);
  await expect(page.getByText("Pass the device to")).toBeVisible();
  await playUntilResults([page]);

  await expect(page).toHaveURL(/\/budget-draft\/results$/);
  // Both teams are on the results, each with a rating total.
  await expect(page.getByText("Asha").first()).toBeVisible();
  await expect(page.getByText("Ben").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible();
});

test("links from before GameVerse still open the same Budget Draft page", async ({ page }) => {
  await prepare(page);
  await page.goto("/new/local/fast-food?from=old-link");
  await expect(page).toHaveURL(/\/budget-draft\/new\/local\/fast-food\?from=old-link$/);
  await page.goto("/room/ABC123");
  await expect(page).toHaveURL(/\/budget-draft\/room\/ABC123$/);
});
