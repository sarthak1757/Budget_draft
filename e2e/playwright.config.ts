import { defineConfig, devices } from "@playwright/test";

// Runs against the production build (npm run build first), served by
// server/src/scripts/e2eServer.ts on an in-memory MongoDB.
const PORT = 4100;

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run e2e:server -w server",
    cwd: "..",
    url: `http://localhost:${PORT}/api/health`,
    env: { E2E_PORT: String(PORT), LOG_LEVEL: "warn" },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
