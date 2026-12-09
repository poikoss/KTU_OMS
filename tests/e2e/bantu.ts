import { readFileSync } from "node:fs";
import { Client } from "pg";
import { TOTP, Secret } from "otpauth";
import { createDecipheriv } from "node:crypto";
import type { Page } from "@playwright/test";

// Pengujian end-to-end memakai database pengembangan lokal (data sintetis) dan akun demo.
// Target lain (mis. simulasi/staging): KTU_UJI_ENV_FILE = berkas env staging, KTU_UJI_URL = alamat aplikasi.
const bacaEnv = (f: string): Record<string, string> => Object.fromEntries(
  readFileSync(f, "utf8").split("\n").map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m![1], m![2]]));
const ENV_STAGING = process.env.KTU_UJI_ENV_FILE ? bacaEnv(process.env.KTU_UJI_ENV_FILE) : null;
export const ENV: Record<string, string> = { ...bacaEnv(".env.local"), ...(ENV_STAGING ?? {}) };
export const UJI_URL = process.env.KTU_UJI_URL ?? "http://127.0.0.1:3000";
/** Koneksi database untuk pemeriksaan uji (lokal: ktu_oms; staging: dari berkas env staging). */
export function dbUji(user: "ktu_owner" | "ktu_app") {
  const password = user === "ktu_owner" ? ENV.KTU_OWNER_PASSWORD : ENV.KTU_APP_PASSWORD;
  if (ENV_STAGING) {
    if (ENV_STAGING.STAGING_DB_SSL_CA_FILE) throw new Error("Uji browser ke database staging non-lokal tidak didukung dari sini.");
    return { host: ENV_STAGING.STAGING_DB_HOST, port: Number(ENV_STAGING.STAGING_DB_PORT_SESI), database: ENV_STAGING.STAGING_DB_NAME ?? "postgres", user, password };
  }
  return { host: "127.0.0.1", port: Number(ENV.PG_PORT), database: "ktu_oms", user, password };
}

function dekripsi(data: string): string {
  const [, iv, tag, isi] = data.split(".");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(ENV.MFA_ENC_KEY, "base64"), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(isi, "base64")), d.final()]).toString("utf8");
}

export async function kodeMfa(login: string): Promise<string> {
  const db = new Client(dbUji("ktu_owner"));
  await db.connect();
  const r = await db.query("SELECT mfa_secret_enc, mfa_langkah_terakhir FROM pengguna WHERE login_id = $1", [login]);
  await db.end();
  const t = new TOTP({ secret: Secret.fromBase32(dekripsi(r.rows[0].mfa_secret_enc)), digits: 6, period: 30 });
  // Kode yang sama tidak boleh dipakai dua kali: tunggu langkah waktu berikutnya bila perlu.
  const langkah = Math.floor(Date.now() / 30000);
  if (r.rows[0].mfa_langkah_terakhir !== null && Number(r.rows[0].mfa_langkah_terakhir) >= langkah) {
    await new Promise((s) => setTimeout(s, (30 - (Date.now() / 1000) % 30) * 1000 + 300));
  }
  return t.generate();
}

export async function masuk(page: Page, login: string) {
  await page.goto("/masuk");
  await page.getByLabel("ID login").fill(login);
  await page.getByLabel("Password").fill(ENV.DEMO_PASSWORD);
  await page.getByRole("button", { name: /Masuk/ }).click();
  if (!login.startsWith("admin") && !login.startsWith("manajemen")) {
    await page.waitForURL((u) => u.pathname === "/");
    return;
  }
  await page.waitForURL(/\/mfa/);
  await page.getByLabel("Kode 6 angka").fill(await kodeMfa(login));
  await page.getByRole("button", { name: "Verifikasi" }).click();
  await page.waitForURL((u) => u.pathname === "/");
}
