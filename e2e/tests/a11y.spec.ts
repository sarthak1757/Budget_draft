import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { playUntilResults, prepare } from "./helpers";

// axe's WCAG 2.1 A/AA rules plus its best practices, on every page and on
// each screen of a game. The result is compared to [] so a failure lists
// every rule, element and fix.
async function violations(page: Page) {
  // Let entrance animations finish: axe reads colours mid-fade otherwise.
  // (The results rows fade in one after another, for a couple of seconds.)
  await page.waitForTimeout(300);
  // Only fades count: the turn timers animate for the whole turn.
  await page.waitForFunction(
    () =>
      document.getAnimations().every((animation) => {
        const effect = animation.effect as KeyframeEffect | null;
        const fades = effect?.getKeyframes().some((frame) => "opacity" in frame) ?? false;
        return !fades || animation.playState !== "running" || effect?.getComputedTiming().endTime === Infinity;
      }),
    undefined,
    { timeout: 10_000 },
  );
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  return results.violations.map((violation) => ({
    rule: violation.id,
    help: violation.help,
    elements: violation.nodes.map((node) => node.target.join(" ")),
  }));
}

const PAGES = [
  "/",
  "/budget-draft",
  "/budget-draft/new/local",
  "/budget-draft/new/local/fast-food",
  "/budget-draft/new/bots/fast-food",
  "/budget-draft/new/online",
  "/budget-draft/new/online/fast-food",
  "/join",
  "/budget-draft/daily",
  "/budget-draft/leaderboard",
  "/budget-draft/stats",
  "/budget-draft/games",
  "/spy",
  "/spy/setup",
  "/spy/online",
  "/admin",
  "/style-guide",
  "/no-such-page",
];

for (const path of PAGES) {
  test(`axe: ${path}`, async ({ page }) => {
    await prepare(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await violations(page)).toEqual([]);
  });
}

test("axe: the how-to-play dialog", async ({ page }) => {
  await page.goto("/budget-draft"); // first visit to the game: the cards open by themselves
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

for (const viewport of [
  { name: "phone", width: 375, height: 667 },
  { name: "desktop", width: 1440, height: 900 },
]) {
  test(`axe: a pass-and-play game on a ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await prepare(page);
    await page.goto("/budget-draft/new/local/fast-food");
    await page.getByRole("textbox", { name: "Player 1 name" }).fill("Asha");
    await page.getByRole("textbox", { name: "Player 2 name" }).fill("Ben");
    await page.getByRole("button", { name: "Start draft" }).click();

    await expect(page.getByText("Pass the device to")).toBeVisible();
    expect(await violations(page), "hand-off screen").toEqual([]);

    await page.getByRole("button", { name: /show me$/ }).click();
    await expect(page.getByRole("button", { name: /^BUY/ })).toBeVisible();
    expect(await violations(page), "board").toEqual([]);

    await playUntilResults([page]);
    expect(await violations(page), "results").toEqual([]);
  });
}

test("axe: an online lobby, board and results", async ({ browser }) => {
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
  await guest.goto(`/join/${code}`);
  await guest.getByRole("textbox", { name: "Your name" }).fill("Guest");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await expect(host.getByText("Guest").first()).toBeVisible();

  expect(await violations(host), "host lobby").toEqual([]);
  expect(await violations(guest), "guest lobby").toEqual([]);

  await guest.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "Start game" }).click();
  await expect(host.getByRole("button", { name: /^BUY/ })).toBeVisible();
  expect(await violations(host), "board").toEqual([]);

  await playUntilResults([host, guest]);
  expect(await violations(host), "results").toEqual([]);

  await hostContext.close();
  await guestContext.close();
});
