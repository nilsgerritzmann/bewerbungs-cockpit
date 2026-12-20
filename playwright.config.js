import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 }, // der erste Lauf nach dem Start des Dev-Servers ist langsam (Vite kompiliert Module)
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: process.env.BASE_URL || "http://localhost:5173", trace: "retain-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "npm run dev", url: "http://localhost:5173", reuseExistingServer: true, timeout: 60_000 },
});
