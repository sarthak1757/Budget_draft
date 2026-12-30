import { expect, test, type Page } from "@playwright/test";
import { prepare } from "./helpers";

async function search(page: Page, nickname: string, game: string, mode: string): Promise<void> {
  await page.getByRole("textbox", { name: "Your nickname" }).fill(nickname);
  await page
    .getByRole("group", { name: `Quick Play ${game}` })
    .getByRole("button", { name: mode })
    .click();
}

test("two strangers are matched and the game deals on its own", async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [ann, bo] = await Promise.all(contexts.map((context) => context.newPage()));
  if (!ann || !bo) {
    throw new Error("Both pages should have opened");
  }
  for (const page of [ann, bo]) {
    await prepare(page);
    await page.goto("/");
  }
  await search(ann, "Ann", "Budget Draft", "Classic");
  await expect(ann.getByText("Budget Draft · Classic · 1 waiting")).toBeVisible();
  await search(bo, "Bo", "Budget Draft", "Classic");

  for (const page of [ann, bo]) {
    await expect(page.getByText("Match found!")).toBeVisible();
    await expect(page).toHaveURL(/\/budget-draft\/room\/[A-Z0-9]{6}$/);
  }
  // The server refuses all of these in a Quick Play room, so nobody is offered them (Ann is the host).
  // Counted once, not with toHaveCount: that would retry until the deal, when the whole lobby goes away.
  await expect(ann.getByText("Room code")).toBeVisible();
  expect(await ann.getByRole("button", { name: "Make private with a PIN" }).count()).toBe(0);
  expect(await ann.getByRole("combobox").count()).toBe(0);
  expect(await ann.getByRole("button", { name: "I'm ready" }).count()).toBe(0);
  await expect(ann.getByText("Match found!")).toBeVisible();

  for (const page of [ann, bo]) {
    await expect(page.getByRole("button", { name: /^BUY/ })).toBeVisible({ timeout: 15_000 });
  }
  await Promise.all(contexts.map((context) => context.close()));
});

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

test("the public rooms error goes away once the server can be reached", async ({ page }) => {
  // Until "serverUp" is set, the game connection goes to a port nobody listens on.
  await page.addInitScript(() => {
    const RealWebSocket = window.WebSocket;
    window.WebSocket = class extends RealWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(document.documentElement.dataset.serverUp === "true" ? url : "ws://127.0.0.1:1", protocols);
      }
    };
  });
  await prepare(page);
  await page.goto("/");
  const rooms = page.getByRole("region", { name: "Public rooms" });
  await expect(rooms.getByRole("alert")).toContainText("Can't reach the game server");
  await page.evaluate(() => {
    document.documentElement.dataset.serverUp = "true";
  });
  await expect(rooms.getByText("No public games right now", { exact: false })).toBeVisible({ timeout: 15_000 });
  await expect(rooms.getByRole("alert")).toBeHidden();
});
