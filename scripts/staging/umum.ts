// Bagian bersama skrip staging. Rahasia hanya dibaca dari berkas env staging (bawaan .env.staging.local,
// tidak pernah di-commit) dan TIDAK PERNAH dicetak. Keluaran skrip hanya berisi nama variabel & hasil cek.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { ClientConfig } from "pg";
import { ROOT } from "../env";

export type EnvStaging = Record<string, string>;

export const BERKAS_BAWAAN = path.join(ROOT, ".env.staging.local");

export function argBerkas(argv = process.argv): string {
  const i = argv.indexOf("--berkas");
  return i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : BERKAS_BAWAAN;
}

export function bacaEnvStaging(berkas: string): EnvStaging {
  if (!existsSync(berkas)) throw new Error(`Berkas env staging tidak ada: ${berkas}. Jalankan "npm run staging:rahasia" dulu.`);
  if ((statSync(berkas).mode & 0o077) !== 0) throw new Error(`Hak akses ${berkas} terlalu longgar. Jalankan: chmod 600 "${berkas}"`);
  const env: EnvStaging = {};
  for (const l of readFileSync(berkas, "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] !== "") env[m[1]] = m[2];
  }
  if (env.KTU_LINGKUNGAN !== "staging") throw new Error("KTU_LINGKUNGAN di berkas staging harus 'staging'.");
  return env;
}

export function perlu(env: EnvStaging, k: string): string {
  if (!env[k]) throw new Error(`${k} belum diisi di berkas env staging.`);
  return env[k];
}

const lokal = (host: string) => ["127.0.0.1", "localhost", "::1"].includes(host);

/** Port PostgreSQL pengembangan lokal (hanya nilai PG_PORT; rahasia lain di .env.local tidak dibaca). */
function portDevLokal(): string | null {
  const f = path.join(ROOT, ".env.local");
  if (!existsSync(f)) return null;
  return readFileSync(f, "utf8").match(/^PG_PORT=(\d+)$/m)?.[1] ?? null;
}

/** TLS: wajib dengan verifikasi sertifikat untuk host non-lokal. Host lokal hanya untuk simulasi. */
function tls(env: EnvStaging, host: string): Pick<ClientConfig, "ssl"> {
  const caFile = env.STAGING_DB_SSL_CA_FILE;
  if (!caFile) {
    if (!lokal(host)) throw new Error("STAGING_DB_SSL_CA_FILE wajib diisi untuk host non-lokal (TLS terverifikasi).");
    return {};
  }
  const ca = readFileSync(caFile, "utf8");
  if (!ca.includes("BEGIN CERTIFICATE")) throw new Error("STAGING_DB_SSL_CA_FILE bukan sertifikat PEM.");
  return { ssl: { ca, rejectUnauthorized: true } };
}

/** Penjaga: menolak menyentuh database pengembangan lokal (ktu_oms di port dev). */
function jagaBukanDev(host: string, port: number) {
  const dev = portDevLokal();
  if (lokal(host) && dev && Number(dev) === port) {
    throw new Error("Target staging menunjuk ke klaster PostgreSQL pengembangan lokal. Ditolak (database lokal tidak boleh disentuh).");
  }
}

/** Koneksi admin (peran 'postgres' Supabase) dari STAGING_ADMIN_URL. Hanya untuk membuat peran & hak dasar. */
export function koneksiAdmin(env: EnvStaging): ClientConfig {
  const u = new URL(perlu(env, "STAGING_ADMIN_URL"));
  jagaBukanDev(u.hostname, Number(u.port || 5432));
  for (const k of [...u.searchParams.keys()]) if (k.startsWith("ssl")) u.searchParams.delete(k);
  return { connectionString: u.toString(), ...tls(env, u.hostname) };
}

/** Koneksi ktu_owner (migrasi, mode sesi) atau ktu_app (mode sesi; aplikasi di Vercel memakai mode transaksi). */
export function koneksi(env: EnvStaging, peran: "ktu_owner" | "ktu_app"): ClientConfig {
  const host = perlu(env, "STAGING_DB_HOST");
  const port = Number(env.STAGING_DB_PORT_SESI ?? 5432);
  jagaBukanDev(host, port);
  return {
    host, port, database: env.STAGING_DB_NAME ?? "postgres",
    user: `${peran}${env.STAGING_DB_USER_SUFFIX ?? ""}`,
    password: perlu(env, peran === "ktu_owner" ? "KTU_OWNER_PASSWORD" : "KTU_APP_PASSWORD"),
    ...tls(env, host),
  };
}

export const hasil: string[] = [];
export function cek(nama: string, ok: boolean | null, info = "") {
  hasil.push(`${ok === null ? "TIDAK DIUJI" : ok ? "LULUS" : "GAGAL"} ${nama}${info ? ` — ${info}` : ""}`);
}
export function selesai(): never {
  console.log(hasil.join("\n"));
  const g = hasil.filter((h) => h.startsWith("GAGAL")).length, t = hasil.filter((h) => h.startsWith("TIDAK DIUJI")).length;
  console.log(`\nRingkasan: ${hasil.length - g - t} LULUS, ${g} GAGAL, ${t} TIDAK DIUJI`);
  process.exit(g ? 1 : t ? 2 : 0);
}
