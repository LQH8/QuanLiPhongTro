import { defineConfig, devices } from "@playwright/test";

/**
 * E2E smoke tests against a running server in demo mode.
 * Browsers are not bundled with the repo: run `npx playwright install chromium` once before `npx playwright test`.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "on-first-retry", locale: "vi-VN" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run build && npm run start", url: "http://localhost:3000", env: { DATA_MODE: "demo", ALLOW_DEMO_IN_PRODUCTION: "1" }, timeout: 240_000, reuseExistingServer: true },
});
