import { expect, type Page } from "@playwright/test";

// Skips the first-visit "how to play" cards and mutes the sound effects.
export async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("budget-draft:seen-how-to-play", "true");
    localStorage.setItem("gameverse:spy:seen-how-to-play", "true");
    localStorage.setItem("budget-draft:muted", "true");
  });
}

// One step of a draft for whoever this page is: reveal the turn after a
// hand-off, buy when buying is allowed, otherwise pass, or vote for the
// first team on offer. Returns false when there was nothing to do.
async function step(page: Page): Promise<boolean> {
  const handoff = page.getByRole("button", { name: /show me$/ });
  if (await handoff.isVisible()) {
    await handoff.click();
    return true;
  }
  const buy = page.getByRole("button", { name: /^BUY/ });
  if ((await buy.isVisible()) && (await buy.isEnabled())) {
    await buy.click();
    return true;
  }
  const pass = page.getByRole("button", { name: /^PASS/ });
  if ((await pass.isVisible()) && (await pass.isEnabled())) {
    await pass.click();
    return true;
  }
  if (await page.getByRole("heading", { name: "Vote for the best team" }).isVisible()) {
    const unvoted = page.locator("button[aria-pressed=false]").filter({ hasText: "Rating total" });
    if (
      (await unvoted.count()) > 0 &&
      (await page.locator("button[aria-pressed=true]").filter({ hasText: "Rating total" }).count()) === 0
    ) {
      await unvoted.first().click();
      return true;
    }
  }
  return false;
}

// Plays every page's turns until all of them show the results.
export async function playUntilResults(pages: Page[], timeoutMs = 90_000): Promise<void> {
  const finished = (page: Page) => page.getByText("Stats winner", { exact: true }).isVisible();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const done = await Promise.all(pages.map(finished));
    if (done.every(Boolean)) {
      return;
    }
    let acted = false;
    for (const page of pages) {
      if (await step(page)) {
        acted = true;
      }
    }
    // Let the board animate to the next turn before looking again.
    await pages[0]?.waitForTimeout(acted ? 300 : 500);
  }
  for (const page of pages) {
    await expect(page.getByText("Stats winner", { exact: true })).toBeVisible();
  }
}
