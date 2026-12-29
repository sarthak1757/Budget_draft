import { expect, test, type Page } from "@playwright/test";
import { prepare } from "./helpers";

async function search(page: Page, nickname: string, game: string, mode: string): Promise<void> {
  await page.getByRole("textbox", { name: "Your nickname" }).fill(nickname);
  await page
    .getByRole("group", { name: `Quick Play ${game}` })
    .getByRole("button", { name: mode })
    .click();
}

test("going back while searching leaves the queue", async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [gone, next] = await Promise.all(contexts.map((context) => context.newPage()));
  if (!gone || !next) {
    throw new Error("Both pages should have opened");
  }
  await prepare(gone);
  await gone.goto("/join");
  await gone.getByRole("link", { name: "GameVerse" }).click();
  await search(gone, "Gone", "Budget Draft", "Auction");
  await expect(gone.getByText("1 waiting", { exact: false }).last()).toBeVisible();
  await gone.goBack();
  await expect(gone).toHaveURL(/\/join$/);

  await prepare(next);
  await next.goto("/");
  await search(next, "Next", "Budget Draft", "Auction");
  // Alone in the queue: not matched with someone who has left the page.
  await expect(next.getByText("Budget Draft · Auction · 1 waiting")).toBeVisible();
  await expect(next).toHaveURL(/\/$/);
  await Promise.all(contexts.map((context) => context.close()));
});
