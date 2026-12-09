import "server-only";
import { Pool, types, type PoolClient } from "pg";

// Kolom DATE dikembalikan apa adanya (YYYY-MM-DD), tanpa pergeseran zona waktu.
types.setTypeParser(1082, (v) => v);

// Koneksi aplikasi memakai akun ktu_app (hak terbatas, tunduk RLS).
function appUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { PG_PORT, KTU_APP_PASSWORD, PG_DATABASE } = process.env;
  if (!PG_PORT || !KTU_APP_PASSWORD) throw new Error("DATABASE_URL belum diatur. Jalankan npm run setup.");
  return `postgres://ktu_app:${encodeURIComponent(KTU_APP_PASSWORD)}@127.0.0.1:${PG_PORT}/${PG_DATABASE ?? "ktu_oms"}`;
}

/**
 * Opsi koneksi untuk database terkelola (Supabase/Vercel), semuanya dari env sisi server:
 * - DATABASE_POOL_MAX: koneksi per instance (bawaan 10 untuk lokal; 1–3 untuk serverless di belakang pooler).
 * - DATABASE_SSL_CA: sertifikat CA (PEM, atau PEM dalam base64). Bila diisi, TLS wajib dan sertifikat
 *   server DIVERIFIKASI; parameter ssl* di URL diabaikan agar tidak menimpa verifikasi ini.
 *   Tidak ada opsi untuk mematikan verifikasi sertifikat.
 */
export function opsiKoneksi(env: Record<string, string | undefined> = process.env, url = appUrl()) {
  const max = Number(env.DATABASE_POOL_MAX ?? 10);
  if (!Number.isInteger(max) || max < 1 || max > 50) throw new Error("DATABASE_POOL_MAX harus bilangan bulat 1–50.");
  const caMentah = env.DATABASE_SSL_CA?.trim();
  if (!caMentah) return { connectionString: url, max, idleTimeoutMillis: 30_000 };
  const ca = (caMentah.includes("BEGIN CERTIFICATE") ? caMentah : Buffer.from(caMentah, "base64").toString("utf8")).trim();
  if (!ca.includes("BEGIN CERTIFICATE")) throw new Error("DATABASE_SSL_CA bukan sertifikat PEM.");
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (k.startsWith("ssl")) u.searchParams.delete(k);
  return { connectionString: u.toString(), max, idleTimeoutMillis: 10_000, ssl: { ca, rejectUnauthorized: true } };
}

const g = globalThis as unknown as { __ktuPool?: Pool };
export function pool(): Pool {
  if (!g.__ktuPool) g.__ktuPool = new Pool(opsiKoneksi());
  return g.__ktuPool;
}

export type Db = PoolClient;

/**
 * Menjalankan fn dalam satu transaksi database, dengan app.user_id diisi
 * sehingga RLS di database ikut menyaring baris (lapis kedua otorisasi).
 */
export async function tx<T>(userId: string | null, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId ?? ""]);
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
