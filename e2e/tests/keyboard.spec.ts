import { expect, test, type Page } from "@playwright/test";
import { prepare } from "./helpers";

// What a keyboard user lands on: the focused element's name, as a screen reader would start it.
function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (element === null || element === document.body) {
      return "(nothing)";
    }
    const label = element.getAttribute("aria-label") ?? element.innerText ?? "";
    return `${element.tagName.toLowerCase()}: ${label.trim().replace(/\s+/g, " ")}`;
  });
}

// Presses Tab until the focus matches, and returns every stop on the way.
async function tabUntil(page: Page, target: RegExp, maxStops = 60): Promise<string[]> {
  const stops: string[] = [];
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press("Tab");
    const now = await focused(page);
    stops.push(now);
    if (target.test(now)) {
      return stops;
    }
  }
  throw new Error(`Never reached ${target} with Tab. Stops: ${stops.join(" | ")}`);
}

test("the lobby and the board work from the keyboard, in a sensible order", async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  await prepare(host);
  await prepare(guest);

  await host.goto("/budget-draft/new/online/fast-food");
  await host.getByRole("textbox", { name: "Your name" }).fill("Host");
  await host.keyboard.press("Enter"); // submits the form
  await expect(host).toHaveURL(/\/budget-draft\/room\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop() ?? "";
  await guest.goto(`/join/${code}`);
  await guest.getByRole("textbox", { name: "Your name" }).fill("Guest");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await expect(host.getByText("Guest").first()).toBeVisible();
  await guest.getByRole("button", { name: "I'm ready" }).click();

  // From the top of the page, the first Tab stop is the skip link, past the header.
  // (Not a reload: the host would hand the room over while away.)
  await host.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute("tabindex");
  });
  await host.keyboard.press("Tab");
  expect(await focused(host)).toBe("a: SKIP TO CONTENT");
  await host.keyboard.press("Enter");
  expect(await focused(host)).toMatch(/^main/);

  // Then the lobby top to bottom: invite, PIN, players, chat, rules, ready, leave.
  const stops = await tabUntil(host, /^button: I'm ready$/);
  const order = [/invite link/i, /Make private/, /Manage Guest/, /Chat message|input/, /Best of 3/, /Increase Budget/, /I'm ready/];
  let last = -1;
  for (const step of order) {
    const at = stops.findIndex((stop) => step.test(stop));
    expect(at, `${step} after the previous stop in: ${stops.join(" | ")}`).toBeGreaterThan(last);
    last = at;
  }
  expect(
    stops.some((stop) => /Budget Draft|PLAY|DAILY/.test(stop)),
    "the header was skipped",
  ).toBe(false);

  await host.keyboard.press("Space");
  await expect(host.getByText("2 of 2 ready")).toBeVisible();
  await tabUntil(host, /^button: Start game$/, 5);
  await host.keyboard.press("Enter");

  // The Start button is gone; focus moves to the board instead of falling back to the page.
  await expect(host.getByRole("button", { name: /^BUY/ })).toBeVisible();
  await expect.poll(() => focused(host)).toBe("h1: Draft board");
  await host.keyboard.press("Tab");
  expect(await focused(host)).toMatch(/^button: BUY/);
  await host.keyboard.press("Tab");
  expect(await focused(host)).toMatch(/^button: PASS/);

  // Enter on PASS passes: it becomes the guest's turn.
  await host.keyboard.press("Enter");
  await expect(guest.getByRole("button", { name: /^PASS/ })).toBeEnabled();

  await hostContext.close();
  await guestContext.close();
});

test("pass and play hands the device over with the focus in the right place", async ({ page }) => {
  await prepare(page);
  await page.goto("/budget-draft/new/local/fast-food");
  await page.getByRole("textbox", { name: "Player 1 name" }).fill("Asha");
  await page.getByRole("textbox", { name: "Player 2 name" }).fill("Ben");
  await page.getByRole("button", { name: "Start draft" }).focus();
  await page.keyboard.press("Enter");

  // Hand-off: the "show me" button already has the focus.
  await expect.poll(() => focused(page)).toBe("button: I'm Asha, show me");
  await page.keyboard.press("Enter");

  // The board: focus on its heading, then BUY is the next stop.
  await expect.poll(() => focused(page)).toBe("h1: Draft board");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toMatch(/^button: BUY/);
  await page.keyboard.press("Enter");

  // Bought: the next hand-off screen, focused again.
  await expect.poll(() => focused(page)).toBe("button: I'm Ben, show me");
});
