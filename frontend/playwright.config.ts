import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL: the running frontend (default http://localhost:3000).
// E2E_LOCAL=1 starts the local API (backend/local/server.py) and `next dev`.
// PW_CHANNEL=chrome uses installed Google Chrome instead of bundled Chromium.
const baseURL = process.env.E2E_BASE_URL || "http://localhost:3000";
const channel = process.env.PW_CHANNEL || undefined;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    channel,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], channel, viewport: { width: 390, height: 844 }, isMobile: false },
      grep: /@phone/,
    },
  ],
  webServer: process.env.E2E_LOCAL
    ? [
        {
          command: "../backend/.venv/bin/python ../backend/local/server.py",
          url: "http://localhost:4000/health",
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command: "npm run dev",
          url: baseURL,
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ]
    : undefined,
});
