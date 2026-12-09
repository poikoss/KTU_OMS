import { readFileSync } from "node:fs";
import { Client } from "pg";
import { TOTP, Secret } from "otpauth";
import { createDecipheriv } from "node:crypto";
import type { Page } from "@playwright/test";

// Pengujian end-to-end memakai database pengembangan lokal (data sintetis) dan akun demo.
export const ENV: Record<string, string> = Object.fromEntries(
  readFileSync(".env.local", "utf8").split("\n").map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m![1], m![2]]));

function dekripsi(data: string): string {
  const [, iv, tag, isi] = data.split(".");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(ENV.MFA_ENC_KEY, "base64"), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(isi, "base64")), d.final()]).toString("utf8");
}

export async function kodeMfa(login: string): Promise<string> {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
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
