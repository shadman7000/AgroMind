import { defineConfig, devices } from "@playwright/test";

const port = process.env.PORT ?? "3000";
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command:
      process.env.PW_DEV === "1"
        ? `node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p ${port}`
        : `node node_modules/next/dist/bin/next start -H 127.0.0.1 -p ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      AUTH_SECRET: process.env.AUTH_SECRET || "ci-playwright-secret-placeholder-1234",
      AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID || "ci-google-client-id",
      AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET || "ci-google-client-secret",
    },
  },
});
