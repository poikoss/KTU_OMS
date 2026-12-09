import "server-only";
import type { Db } from "./db";
import { audit, type Meta } from "./audit";
import { cocokPassword, hashPassword } from "./password";
import type { Peran } from "./izin";

// Aturan percobaan masuk. Dipisah dari server action agar bisa diuji otomatis.
export const BATAS_GAGAL_AKUN = 5;   // percobaan salah berturut-turut sebelum akun dikunci
export const KUNCI_MENIT = 15;
export const BATAS_GAGAL_IP = 30;    // per 15 menit per alamat IP

export const PESAN_GAGAL = "ID login atau password salah. Periksa kembali, perhatikan huruf besar/kecil pada password.";
export const PESAN_TERKUNCI = `Akun dikunci sementara karena terlalu banyak percobaan salah. Coba lagi setelah ${KUNCI_MENIT} menit, atau minta Admin membukanya.`;
export const PESAN_BATAS_IP = "Terlalu banyak percobaan masuk dari perangkat ini. Tunggu 15 menit lalu coba lagi.";

// Hash tiruan agar waktu respons sama walau ID login tidak ada.
let hashTiruan: Promise<string> | null = null;
const tiruan = () => (hashTiruan ??= hashPassword(crypto.randomUUID()));

export type HasilMasuk =
  | { ok: true; penggunaId: string; peran: Peran; wajibGanti: boolean; mfaAktif: boolean }
  | { ok: false; error: string };

/**
 * Memeriksa kredensial dalam transaksi `db` yang sudah dibuka pemanggil.
 * Mencatat percobaan, menghitung gagal berturut-turut, mengunci akun, dan menulis audit.
 * Tidak membuat sesi; itu tugas pemanggil bila hasilnya ok.
 */
export async function cobaMasuk(db: Db, loginIdMentah: string, password: string, meta: Meta): Promise<HasilMasuk> {
  const loginId = loginIdMentah.trim().toLowerCase().slice(0, 60);
  const ip = meta.ip ?? "lokal";
  // Tabel akun ber-RLS dan belum ada identitas: semua langkah sebelum password cocok memakai fungsi auth_* yang sempit.
  const gagalIp = (await db.query("SELECT auth_gagal_ip($1) AS n", [ip])).rows[0].n;
  if (gagalIp >= BATAS_GAGAL_IP) {
    await audit(db, meta, { penggunaId: null, loginId, aksi: "auth.masuk", hasil: "DITOLAK", alasan: "Batas percobaan per IP" });
    return { ok: false, error: PESAN_BATAS_IP };
  }
  const r = await db.query("SELECT * FROM auth_kredensial($1)", [loginId]);
  const u = r.rows[0];
  const cocok = await cocokPassword(u?.password_hash ?? (await tiruan()), password);
  const terkunci = !!(u?.terkunci_sampai && new Date(u.terkunci_sampai) > new Date());
  await db.query("SELECT auth_catat_percobaan($1,$2,$3)", [loginId, ip, !!(u && cocok && u.aktif && !terkunci)]);
  if (u && terkunci) {
    // Password benar pun ditolak selama terkunci.
    await audit(db, meta, { penggunaId: u.id, loginId, aksi: "auth.masuk", hasil: "DITOLAK", alasan: "Akun terkunci sementara" });
    return { ok: false, error: PESAN_TERKUNCI };
  }
  if (!u || !cocok || !u.aktif) {
    // Kunci yang sudah kedaluwarsa memulai hitungan dari nol (dihitung di auth_akun_gagal).
    if (u) await db.query("SELECT auth_akun_gagal($1, $2, $3)", [u.id, BATAS_GAGAL_AKUN, KUNCI_MENIT]);
    await audit(db, meta, { penggunaId: u?.id ?? null, loginId, aksi: "auth.masuk", hasil: "DITOLAK", alasan: !u ? "ID tidak dikenal" : !u.aktif ? "Akun nonaktif" : "Password salah" });
    return { ok: false, error: PESAN_GAGAL };
  }
  // Password cocok: sisa transaksi (reset hitungan, sesi baru, audit) berjalan atas nama pengguna ini.
  await db.query("SELECT set_config('app.user_id', $1, true)", [u.id]);
  await db.query("SELECT auth_akun_berhasil()");
  await audit(db, meta, { penggunaId: u.id, loginId, aksi: "auth.masuk", hasil: "BERHASIL" });
  return { ok: true, penggunaId: u.id, peran: u.peran_dasar, wajibGanti: u.wajib_ganti_password, mfaAktif: u.mfa_aktif };
}
