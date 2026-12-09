// Memuat .env.local untuk skrip CLI (Next.js memuatnya sendiri untuk aplikasi).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(__dirname, "..");
export const ENV_FILE = path.join(ROOT, ".env.local");

export function loadEnv(): void {
  if (!existsSync(ENV_FILE)) return;
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variabel lingkungan ${name} belum diisi. Jalankan "npm run setup" dulu.`);
  return v;
}

export function dbUrl(user: "owner" | "app", database?: string): string {
  const port = need("PG_PORT");
  const db = database ?? process.env.PG_DATABASE ?? "ktu_oms";
  const [u, p] = user === "owner"
    ? ["ktu_owner", need("KTU_OWNER_PASSWORD")]
    : ["ktu_app", need("KTU_APP_PASSWORD")];
  return `postgres://${u}:${encodeURIComponent(p)}@127.0.0.1:${port}/${db}`;
}
