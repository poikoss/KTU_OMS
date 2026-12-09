import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { tx, type Db } from "./db";
import { sha256, tokenAcak } from "./kripto";
import { audit, type Meta } from "./audit";
import { punya, type PenggunaAkses, type Peran } from "./izin";
import { muatAkses } from "./akses";
export { muatAkses };

export const COOKIE = "ktu_sesi";
export const UMUR_JAM = 12;          // batas mutlak sesi
export const DIAM_JAM = 4;           // keluar otomatis bila tidak aktif

export interface AuthUser extends PenggunaAkses {
  loginId: string;
  nama: string;
  karyawanId: string | null;
  sesiId: string;
  mfaLolos: boolean;
  mfaAktif: boolean;
  wajibGanti: boolean;
}

export const wajibMfa = (peran: Peran) => peran === "ADMIN" || peran === "MANAJEMEN";

export async function metaPermintaan(): Promise<Meta> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
  return { ip, ua: h.get("user-agent") };
}

/** Membuat sesi baru dan memasang cookie. Token asli hanya ada di cookie. */
export async function buatSesi(db: Db, penggunaId: string, mfaLolos: boolean, meta: Meta): Promise<void> {
  const token = tokenAcak(32);
  await db.query(
    `INSERT INTO sesi (id, pengguna_id, kedaluwarsa, mfa_lolos, ip, user_agent)
     VALUES ($1,$2, now() + make_interval(hours => $3), $4, $5, $6)`,
    [sha256(token), penggunaId, UMUR_JAM, mfaLolos, meta.ip, meta.ua?.slice(0, 300) ?? null]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: UMUR_JAM * 3600,
  });
}

export async function hapusSesi(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await tx(null, (db) => db.query("SELECT auth_hapus_sesi($1)", [sha256(token)]));
  jar.delete(COOKIE);
}

/** Membaca pengguna dari cookie sesi (sekali per permintaan). */
export const penggunaSaatIni = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = sha256(token);
  return tx(null, async (db) => {
    // Sebelum identitas diketahui, sesi dibaca lewat auth_sesi (tabel sesi & pengguna ber-RLS);
    // terakhir_aktif diperbarui di dalam fungsi itu (paling sering 5 menit sekali).
    const r = await db.query("SELECT * FROM auth_sesi($1, $2)", [id, DIAM_JAM]);
    if (!r.rowCount) return null;
    const row = r.rows[0];
    await db.query("SELECT set_config('app.user_id', $1, true)", [row.id]);
    const akses = await muatAkses(db, row.id, row.peran_dasar);
    return {
      id: row.id, loginId: row.login_id, nama: row.nama_tampil, peran: row.peran_dasar,
      karyawanId: row.karyawan_id, sesiId: row.sesi_id, mfaLolos: row.mfa_lolos,
      mfaAktif: row.mfa_aktif, wajibGanti: row.wajib_ganti_password, ...akses,
    };
  });
});

/**
 * Wajib dipanggil di setiap halaman dan aksi yang dilindungi.
 * Mengarahkan ke login / ganti password / MFA bila perlu, lalu memeriksa izin.
 */
export async function wajibMasuk(izin?: string): Promise<AuthUser> {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  if (u.wajibGanti) redirect("/ganti-password");
  if (wajibMfa(u.peran) && !u.mfaLolos) redirect(u.mfaAktif ? "/mfa" : "/mfa/atur");
  if (izin && !punya(u, izin)) {
    const meta = await metaPermintaan();
    await tx(u.id, (db) => audit(db, meta, { penggunaId: u.id, loginId: u.loginId, aksi: "akses.halaman", entitas: izin, hasil: "DITOLAK" }));
    redirect("/tidak-diizinkan");
  }
  return u;
}

/** Untuk API: kembalikan pengguna atau null (tanpa redirect). */
export async function penggunaApi(): Promise<AuthUser | null> {
  const u = await penggunaSaatIni();
  if (!u || u.wajibGanti || (wajibMfa(u.peran) && !u.mfaLolos)) return null;
  return u;
}
