import { expect, test } from "@playwright/test";
import { playUntilResults, prepare } from "./helpers";

test("two players in separate browsers play an online game", async ({ browser }) => {
  // Two contexts: separate storage, like two phones.
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  await prepare(host);
  await prepare(guest);

  await host.goto("/budget-draft/new/online/fast-food");
  await host.getByRole("textbox", { name: "Your name" }).fill("Host");
  await host.getByRole("button", { name: "Create room" }).click();
  await expect(host).toHaveURL(/\/budget-draft\/room\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop() ?? "";

  await guest.goto("/join");
  await guest.getByRole("textbox", { name: "Room code" }).fill(code);
  await guest.getByRole("textbox", { name: "Your name" }).fill("Guest");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await expect(guest).toHaveURL(new RegExp(`/budget-draft/room/${code}$`));

  // Both seats show up in both lobbies.
  for (const page of [host, guest]) {
    await expect(page.getByText("Host").first()).toBeVisible();
    await expect(page.getByText("Guest").first()).toBeVisible();
  }

  await guest.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "I'm ready" }).click();
  await expect(host.getByText("2 of 2 ready")).toBeVisible();
  await host.getByRole("button", { name: "Start game" }).click();

  await playUntilResults([host, guest]);

  await hostContext.close();
  await guestContext.close();
});
