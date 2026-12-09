import { Pool } from "pg";
import { muatAkses } from "../src/lib/akses";
import { jalankan } from "../src/lib/services/jalankan";
import type { Ktx } from "../src/lib/services/konteks";
import type { Peran } from "../src/lib/izin";

import { dbUrl } from "../scripts/env";

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
/**
 * Koneksi pemilik database uji, HANYA untuk fixture yang di aplikasi dikerjakan fungsi auth_* sebelum identitas
 * ada (mencari akun dari ID login, membaca secret MFA untuk membuat kode uji). Uji akses tetap memakai `pool` (ktu_app).
 */
export const poolPemilik = new Pool({ connectionString: dbUrl("owner", "ktu_oms_test") });
const meta = { ip: "127.0.0.1", ua: "vitest" };

export type U = Ktx["u"];
export async function sebagai(login: string): Promise<U> {
  const r = await poolPemilik.query("SELECT id, peran_dasar FROM pengguna WHERE login_id = $1", [login]);
  if (!r.rowCount) throw new Error(`akun ${login} tidak ada`);
  // Seperti penggunaSaatIni(): akses dimuat di bawah identitas pengguna itu sendiri (ktu_app + RLS).
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.user_id', $1, true)", [r.rows[0].id]);
    const akses = await muatAkses(c, r.rows[0].id, r.rows[0].peran_dasar as Peran);
    await c.query("COMMIT");
    return { id: r.rows[0].id, peran: r.rows[0].peran_dasar, loginId: login, ...akses };
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

export const jalan = <T>(u: U, fn: (k: Ktx) => Promise<T>) => jalankan(u, meta, fn);

/** Kueri SQL langsung sebagai pengguna tertentu (untuk menguji RLS tanpa lewat layanan). */
export async function sqlSebagai(u: U | null, sql: string, p: unknown[] = []) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.user_id', $1, true)", [u?.id ?? ""]);
    const r = await c.query(sql, p);
    await c.query("COMMIT");
    return r;
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

/**
 * Membaca "kebenaran" database untuk pembanding uji. Sebagai Admin (melihat semua baris), karena tabel
 * operasional ber-RLS: kueri tanpa identitas pengguna memang tidak mengembalikan baris.
 */
let adminUji: U | null = null;
export async function baca(sql: string, p: unknown[] = []) {
  adminUji ??= await sebagai("admin.demo");
  return sqlSebagai(adminUji, sql, p);
}

export async function id(sql: string, p: unknown[] = []): Promise<string> {
  const r = await baca(sql, p);
  return r.rows[0].id;
}
