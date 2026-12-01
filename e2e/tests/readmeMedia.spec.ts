import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { playUntilResults, prepare } from "./helpers";

// Refreshes the screenshots and the GIF in the README (docs/media).
// Skipped in normal runs: CAPTURE=1 npm run e2e -- readmeMedia
// The GIF needs ffmpeg on the PATH.

const OUT = join(import.meta.dirname, "..", "..", "docs", "media");
test.skip(!process.env.CAPTURE, "only when refreshing the README media");
test.setTimeout(180_000);

async function startGame(page: Page, names: string[]): Promise<void> {
  await prepare(page);
  await page.goto("/budget-draft/new/local/fast-food");
  for (let i = 2; i < names.length; i++) {
    await page.getByRole("button", { name: "+ Add player" }).click();
  }
  for (const [i, name] of names.entries()) {
    await page.getByRole("textbox", { name: `Player ${i + 1} name` }).fill(name);
  }
  await page.getByRole("button", { name: "Start draft" }).click();
}

// A few turns in, so the teams have something in them: buy two, pass one.
// The hand-off screen only shows when the device changes hands.
async function revealTurn(page: Page): Promise<void> {
  const handoff = page.getByRole("button", { name: /show me$/ });
  const buy = page.getByRole("button", { name: /^BUY/ });
  await expect(handoff.or(buy).first()).toBeVisible();
  if (await handoff.isVisible()) {
    await handoff.click();
  }
  await expect(buy).toBeVisible();
}

async function playTurns(page: Page, turns: number, pause: number): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await revealTurn(page);
    await page.waitForTimeout(pause);
    const buy = page.getByRole("button", { name: /^BUY/ });
    if (i % 3 !== 2 && (await buy.isEnabled())) {
      await buy.click();
    } else {
      await page.getByRole("button", { name: /^PASS/ }).click();
    }
    await page.waitForTimeout(pause);
  }
  await revealTurn(page);
  await page.waitForTimeout(1200);
}

test("desktop screenshots", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await prepare(page);
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, "desktop-home.png") });

  await startGame(page, ["Asha", "Ben", "Chloe"]);
  await playTurns(page, 6, 100);
  await page.screenshot({ path: join(OUT, "desktop-board.png") });
  await context.close();
});

test("phone screenshots", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await startGame(page, ["Asha", "Ben", "Chloe"]);
  await playTurns(page, 6, 100);
  await page.screenshot({ path: join(OUT, "phone-board.png") });
  await playUntilResults([page]);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(OUT, "phone-results.png") });
  await context.close();
});

test("game GIF", async ({ browser }) => {
  const videoDir = join(OUT, ".video");
  rmSync(videoDir, { recursive: true, force: true });
  mkdirSync(videoDir, { recursive: true });
  const size = { width: 1100, height: 760 };
  const context = await browser.newContext({ viewport: size, recordVideo: { dir: videoDir, size } });
  const page = await context.newPage();
  await startGame(page, ["Asha", "Ben"]);
  await playTurns(page, 7, 650);
  await page.waitForTimeout(600);
  await playUntilResults([page]);
  await page.waitForTimeout(2500);
  const video = await page.video()?.path();
  await context.close();
  if (video === undefined) throw new Error("no video");

  // Two passes: a palette from the whole clip, then the GIF with that palette.
  const filters = "fps=10,scale=640:-1:flags=lanczos";
  const palette = join(videoDir, "palette.png");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-vf", `${filters},palettegen=max_colors=64:stats_mode=diff`, palette]);
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    video,
    "-i",
    palette,
    "-lavfi",
    `${filters} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
    join(OUT, "game.gif"),
  ]);
  rmSync(videoDir, { recursive: true, force: true });
});
