import { expect, test, type Page } from "@playwright/test";
import { prepare } from "./helpers";

// One step of Spy for whoever this page is. Returns false when there was nothing to do.
async function spyStep(page: Page): Promise<boolean> {
  const click = async (name: RegExp | string) => {
    const button = page.getByRole("button", { name }).first();
    if ((await button.isVisible()) && (await button.isEnabled())) {
      await button.click();
      return true;
    }
    return false;
  };
  // Pass-and-play: hand-offs and the secret card.
  if (await click(/show me$/)) return true;
  // Pick-a-card: tap the first card still face down.
  const cards = page.getByRole("list", { name: "Face-down cards" });
  if (await cards.isVisible()) {
    await cards
      .getByRole("button", { name: /^Pick card/ })
      .first()
      .click();
    return true;
  }
  // Pass-and-play cards: "Pass it on" unlocks once the card was looked at and hidden again.
  const passOn = page.getByRole("button", { name: /Pass it on|Start →/ });
  if (await passOn.isVisible()) {
    if (await passOn.isDisabled()) {
      const tap = page.getByRole("button", { name: "Tap to see your card" });
      if (await tap.isVisible()) await tap.click();
      await expect(page.getByText(/Your word|You are the imposter/)).toBeVisible();
      await page.getByRole("button", { name: "Hide your card" }).click();
    }
    await passOn.click();
    return true;
  }
  if (await click(/^Next →$/)) return true;
  if (await click(/Start voting/)) return true;
  // Online: type a clue when it's your turn.
  const clue = page.getByRole("textbox", { name: "Your clue" });
  if (await clue.isVisible()) {
    await clue.fill(`clue${Date.now() % 1000}`);
    await page.getByRole("button", { name: "Send" }).click();
    return true;
  }
  // Votes: pick the first player on offer.
  const voteList = page.getByRole("list", { name: "Vote for a player" });
  if (await voteList.isVisible()) {
    const choice = voteList.getByRole("button").first();
    if ((await choice.isEnabled()) && (await choice.getAttribute("aria-pressed")) === "false") {
      await choice.click();
      await click("Lock in my vote");
      return true;
    }
  }
  if (await click("Lock in my vote")) return true;
  const guesses = page.getByRole("list", { name: "Guess the word" });
  if (await guesses.isVisible()) {
    await guesses.getByRole("button").first().click();
    return true;
  }
  if (await click(/The imposter gets one guess|See who won|Next round/)) return true;
  if (await click("Got it")) return true;
  return false;
}

async function playUntil(pages: Page[], done: (page: Page) => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await Promise.all(pages.map(done))).every(Boolean)) {
      return;
    }
    let acted = false;
    for (const page of pages) {
      if (await spyStep(page)) acted = true;
    }
    await pages[0]?.waitForTimeout(acted ? 200 : 400);
  }
  throw new Error("The game didn't finish in time");
}

test("four players play Spy pass-and-play on one phone", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await page.getByRole("link", { name: /Spy/ }).first().click();
  await expect(page).toHaveURL(/\/spy$/);
  await page.getByRole("link", { name: /Pass & Play/ }).click();
  for (const [index, name] of ["Asha", "Ben", "Chen", "Dev"].entries()) {
    await page.getByRole("textbox", { name: `Player ${index + 1} name` }).fill(name);
  }
  await page.getByRole("button", { name: "Deal the cards" }).click();
  await expect(page).toHaveURL(/\/spy\/play$/);

  await playUntil([page], (p) => p.getByRole("button", { name: "Play again" }).isVisible());
  await expect(page.getByText(/The (imposters|citizens) win|Nobody wins/)).toBeVisible();
  await expect(page.getByText("The word was")).toBeVisible();

  // The scoreboard is kept on the phone.
  await page.goto("/spy");
  await expect(page.getByText("Scores on this phone")).toBeVisible();
});

test("three players play Spy online, with typed clues and secret votes", async ({ browser }) => {
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  for (const page of pages) await prepare(page);
  const [host, ...guests] = pages as [Page, Page, Page];

  await host.goto("/spy/online");
  await host.getByRole("textbox", { name: "Your name" }).fill("Host");
  await host.getByRole("button", { name: "Create room" }).click();
  await expect(host).toHaveURL(/\/spy\/room\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop() ?? "";

  for (const [index, guest] of guests.entries()) {
    await guest.goto("/join");
    await guest.getByRole("textbox", { name: "Room code" }).fill(code);
    await guest.getByRole("textbox", { name: "Your name" }).fill(`Guest ${index + 1}`);
    await guest.getByRole("button", { name: "Join", exact: true }).click();
    await expect(guest).toHaveURL(new RegExp(`/spy/room/${code}$`));
  }
  await expect(host.getByText("Players (3/20)")).toBeVisible();
  for (const page of pages) await page.getByRole("button", { name: "I'm ready" }).click();
  await expect(host.getByText("3 of 3 ready")).toBeVisible();
  await host.getByRole("button", { name: "Start game" }).click();

  // Nobody is told the category during the game.
  for (const page of pages) {
    await expect(page.getByRole("heading", { name: "Round 1" })).toBeVisible();
    await expect(page.getByText(/categor/i)).toHaveCount(0);
  }

  await playUntil(pages, (p) => p.getByText(/The (imposters|citizens) win|Nobody wins/).isVisible());
  for (const page of pages) await expect(page.getByText("The word was")).toBeVisible();
  await host.getByRole("button", { name: "Rematch" }).click();
  for (const page of pages) await expect(page.getByText("Round 1", { exact: false }).first()).toBeVisible();

  await Promise.all(contexts.map((context) => context.close()));
});
