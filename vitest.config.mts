import { defineConfig } from "vitest/config";
import path from "node:path";
import { readFileSync, existsSync } from "node:fs";

// Uji memakai database terpisah ktu_oms_test (dibuat ulang setiap kali uji dijalankan).
const env: Record<string, string> = {};
if (existsSync(".env.local")) {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
}
const appUrl = env.KTU_APP_PASSWORD
  ? `postgres://ktu_app:${encodeURIComponent(env.KTU_APP_PASSWORD)}@127.0.0.1:${env.PG_PORT}/ktu_oms_test` : "";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/kosong.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integrasi/**/*.test.ts"],
    globalSetup: ["tests/siapkan-db.ts"],
    env: { ...env, DATABASE_URL: appUrl, PG_DATABASE: "ktu_oms_test", UJI_PASSWORD: "uji-password-sintetis-123" },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
