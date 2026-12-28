import { loadEnvConfig } from "@next/env";
import { defineConfig, devices } from "@playwright/test";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

export default defineConfig({
  testDir: "e2e",
  // The tests share one local database.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: { command: "pnpm dev", url: "http://localhost:3000/login", reuseExistingServer: true },
});
