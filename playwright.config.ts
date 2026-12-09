import { defineConfig, devices } from "@playwright/test";

// Butuh `npm run db` dan `npm run dev` berjalan (database pengembangan berisi data sintetis).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_URL ?? "http://127.0.0.1:3000", trace: "off", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } },
    { name: "hp-android", use: { ...devices["Pixel 7"] } },
    { name: "hp-iphone", use: { ...devices["iPhone 14"], defaultBrowserType: "chromium" } },
  ],
});
