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

const g = globalThis as unknown as { __ktuPool?: Pool };
export function pool(): Pool {
  if (!g.__ktuPool) {
    g.__ktuPool = new Pool({ connectionString: appUrl(), max: 10, idleTimeoutMillis: 30_000 });
  }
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
