import { Salah, AksesDitolak } from "../galat";
import { hashPassword, passwordSementara } from "../password";
import { JENIS_PERSETUJUAN, type Peran } from "../izin";
import { catat, wajibIzin, wajibTeks, type Ktx } from "./konteks";

export async function daftarAkun(k: Ktx) {
  await wajibIzin(k, "akun.kelola");
  return (await k.db.query(
    `SELECT p.id, p.login_id, p.nama_tampil, p.peran_dasar, p.aktif, p.mfa_aktif, p.terakhir_login, p.terkunci_sampai, p.wajib_ganti_password,
            kr.nomor_karyawan, (SELECT string_agg(DISTINCT pf.nama, ', ') FROM pengguna_peran pp JOIN peran_fungsional pf ON pf.kode = pp.peran_kode WHERE pp.pengguna_id = p.id) AS peran_fungsional
     FROM pengguna p LEFT JOIN karyawan kr ON kr.id = p.karyawan_id ORDER BY p.peran_dasar, p.nama_tampil`)).rows;
}

export async function detailAkun(k: Ktx, id: string) {
  await wajibIzin(k, "akun.kelola");
  const p = (await k.db.query(
    `SELECT p.id, p.login_id, p.nama_tampil, p.peran_dasar, p.aktif, p.mfa_aktif, p.terakhir_login, p.terkunci_sampai, p.wajib_ganti_password,
            p.karyawan_id, kr.nama AS karyawan_nama, kr.nomor_karyawan, p.dibuat_pada
     FROM pengguna p LEFT JOIN karyawan kr ON kr.id = p.karyawan_id WHERE p.id = $1`, [id])).rows[0];
  if (!p) return null;
  const peran = (await k.db.query(
    `SELECT pp.id, pp.peran_kode, pf.nama, s.nama AS site, g.nama AS gudang FROM pengguna_peran pp JOIN peran_fungsional pf ON pf.kode = pp.peran_kode
     LEFT JOIN site s ON s.id = pp.site_id LEFT JOIN gudang g ON g.id = pp.gudang_id WHERE pp.pengguna_id = $1 ORDER BY pf.nama`, [id])).rows;
  const tugas = (await k.db.query(
    `SELECT t.id, t.jenis_dokumen, s.nama AS site FROM penugasan_persetujuan t LEFT JOIN site s ON s.id = t.site_id WHERE t.pengguna_id = $1`, [id])).rows;
  return { ...p, peran, tugas };
}

/**
 * Membuat akun. Password sementara dibuat sistem, ditampilkan SEKALI ke Admin,
 * dan wajib diganti saat masuk pertama. Admin tidak pernah melihat password yang dipakai.
 */
export async function buatAkun(k: Ktx, i: { loginId: string; namaTampil: string; peranDasar: Peran; karyawanId?: string | null }): Promise<{ id: string; passwordSementara: string }> {
  await wajibIzin(k, "akun.kelola");
  const loginId = wajibTeks(i.loginId, "ID login", 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(loginId)) throw new Salah("ID login hanya boleh huruf kecil, angka, titik, minus, garis bawah (3–40 karakter).");
  if (/^[0-9a-f]{8}-/.test(loginId)) throw new Salah("ID login tidak boleh berbentuk ID internal sistem.");
  if (!["ADMIN", "MANAJEMEN", "KARYAWAN"].includes(i.peranDasar)) throw new Salah("Pilih peran.");
  const pw = passwordSementara();
  const r = await k.db.query(
    `INSERT INTO pengguna (login_id, nama_tampil, karyawan_id, peran_dasar, password_hash, wajib_ganti_password, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,true,$6) RETURNING id`,
    [loginId, wajibTeks(i.namaTampil, "Nama", 120), i.karyawanId || null, i.peranDasar, await hashPassword(pw), k.u.id]);
  await catat(k, "akun.buat", "pengguna", r.rows[0].id, { loginId, peranDasar: i.peranDasar, karyawanId: i.karyawanId ?? null });
  return { id: r.rows[0].id, passwordSementara: pw };
}

/** Reset password oleh Admin setelah verifikasi identitas (cara verifikasi TERTUNDA). */
export async function resetPassword(k: Ktx, id: string, verifikasi: string): Promise<string> {
  await wajibIzin(k, "akun.kelola");
  if (id === k.u.id) throw new Salah("Ganti password Anda sendiri lewat menu Akun Saya.");
  const cara = wajibTeks(verifikasi, "Cara verifikasi identitas", 300);
  const pw = passwordSementara();
  const r = await k.db.query(
    `UPDATE pengguna SET password_hash = $2, wajib_ganti_password = true, gagal_login = 0, terkunci_sampai = NULL WHERE id = $1 RETURNING login_id`,
    [id, await hashPassword(pw)]);
  if (!r.rowCount) throw new Salah("Akun tidak ditemukan.");
  await k.db.query("DELETE FROM sesi WHERE pengguna_id = $1", [id]);
  await catat(k, "akun.reset_password", "pengguna", id, { loginId: r.rows[0].login_id }, undefined, `Verifikasi: ${cara}`);
  return pw;
}

export async function resetMfa(k: Ktx, id: string, verifikasi: string): Promise<void> {
  await wajibIzin(k, "akun.kelola");
  if (id === k.u.id) throw new AksesDitolak("Anda tidak bisa mereset MFA akun Anda sendiri. Minta Admin lain.", "akun.mfa.diri");
  const cara = wajibTeks(verifikasi, "Cara verifikasi identitas", 300);
  await k.db.query("UPDATE pengguna SET mfa_aktif = false, mfa_secret_enc = NULL, mfa_langkah_terakhir = NULL WHERE id = $1", [id]);
  await k.db.query("DELETE FROM sesi WHERE pengguna_id = $1", [id]);
  await catat(k, "akun.reset_mfa", "pengguna", id, undefined, undefined, `Verifikasi: ${cara}`);
}

export async function ubahAkun(k: Ktx, id: string, i: { namaTampil: string; peranDasar: Peran; aktif: boolean; karyawanId?: string | null }) {
  await wajibIzin(k, "akun.kelola");
  const lama = (await k.db.query("SELECT login_id, nama_tampil, peran_dasar, aktif, karyawan_id FROM pengguna WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Akun tidak ditemukan.");
  if (id === k.u.id && (i.peranDasar !== lama.peran_dasar || !i.aktif)) {
    throw new AksesDitolak("Anda tidak bisa mengubah peran atau menonaktifkan akun Anda sendiri.", "akun.ubah.diri");
  }
  if (!["ADMIN", "MANAJEMEN", "KARYAWAN"].includes(i.peranDasar)) throw new Salah("Pilih peran.");
  if (lama.peran_dasar === "ADMIN" && (i.peranDasar !== "ADMIN" || !i.aktif)) {
    const n = (await k.db.query("SELECT count(*)::int AS n FROM pengguna WHERE peran_dasar = 'ADMIN' AND aktif AND id <> $1", [id])).rows[0].n;
    if (n === 0) throw new Salah("Harus selalu ada minimal satu Admin aktif.");
  }
  await k.db.query("UPDATE pengguna SET nama_tampil = $2, peran_dasar = $3, aktif = $4, karyawan_id = $5 WHERE id = $1",
    [id, wajibTeks(i.namaTampil, "Nama", 120), i.peranDasar, i.aktif, i.karyawanId || null]);
  if (!i.aktif || i.peranDasar !== lama.peran_dasar) await k.db.query("DELETE FROM sesi WHERE pengguna_id = $1", [id]);
  if (i.peranDasar !== "KARYAWAN") await k.db.query("DELETE FROM pengguna_peran WHERE pengguna_id = $1", [id]);
  await catat(k, "akun.ubah", "pengguna", id, i, lama);
}

export async function tambahPeran(k: Ktx, penggunaId: string, peranKode: string, cakupan: { siteId?: string | null; gudangId?: string | null }) {
  await wajibIzin(k, "akun.kelola");
  const p = (await k.db.query("SELECT peran_dasar FROM pengguna WHERE id = $1", [penggunaId])).rows[0];
  if (!p) throw new Salah("Akun tidak ditemukan.");
  if (p.peran_dasar !== "KARYAWAN") throw new Salah("Peran fungsional hanya untuk akun Karyawan. Admin sudah memegang semua akses; Manajemen memakai penugasan persetujuan.");
  if (cakupan.siteId && cakupan.gudangId) throw new Salah("Pilih site ATAU gudang, bukan keduanya.");
  await k.db.query("INSERT INTO pengguna_peran (pengguna_id, peran_kode, site_id, gudang_id, dibuat_oleh) VALUES ($1,$2,$3,$4,$5)",
    [penggunaId, peranKode, cakupan.siteId || null, cakupan.gudangId || null, k.u.id]);
  await catat(k, "akun.peran.tambah", "pengguna", penggunaId, { peranKode, ...cakupan });
}

export async function hapusPeran(k: Ktx, id: string) {
  await wajibIzin(k, "akun.kelola");
  const r = await k.db.query("DELETE FROM pengguna_peran WHERE id = $1 RETURNING pengguna_id, peran_kode, site_id, gudang_id", [id]);
  if (r.rowCount) await catat(k, "akun.peran.hapus", "pengguna", r.rows[0].pengguna_id, undefined, r.rows[0]);
}

/** Penugasan persetujuan: tidak seorang pun boleh menugaskan dirinya sendiri (arsitektur §8.1.3). */
export async function tambahPenugasan(k: Ktx, penggunaId: string, jenis: string, siteId: string | null) {
  await wajibIzin(k, "akun.kelola");
  if (penggunaId === k.u.id) throw new AksesDitolak("Tidak seorang pun boleh memberi dirinya sendiri kewenangan persetujuan.", "penugasan.diri");
  if (!(jenis in JENIS_PERSETUJUAN)) throw new Salah("Jenis dokumen tidak dikenal.");
  const p = (await k.db.query("SELECT peran_dasar FROM pengguna WHERE id = $1", [penggunaId])).rows[0];
  if (!p) throw new Salah("Akun tidak ditemukan.");
  if (p.peran_dasar === "ADMIN") throw new Salah("Admin sudah memegang kewenangan persetujuan di semua modul.");
  await k.db.query("INSERT INTO penugasan_persetujuan (pengguna_id, jenis_dokumen, site_id, dibuat_oleh) VALUES ($1,$2,$3,$4)", [penggunaId, jenis, siteId || null, k.u.id]);
  await catat(k, "penugasan.tambah", "pengguna", penggunaId, { jenis, siteId });
}

export async function hapusPenugasan(k: Ktx, id: string) {
  await wajibIzin(k, "akun.kelola");
  const r = await k.db.query("DELETE FROM penugasan_persetujuan WHERE id = $1 RETURNING pengguna_id, jenis_dokumen, site_id", [id]);
  if (r.rowCount) await catat(k, "penugasan.hapus", "pengguna", r.rows[0].pengguna_id, undefined, r.rows[0]);
}


/** Membuka kunci akun (setelah terlalu banyak percobaan salah). Wajib beralasan; tercatat di audit. */
export async function bukaKunci(k: Ktx, id: string, alasan: string) {
  await wajibIzin(k, "akun.kelola");
  const a = wajibTeks(alasan, "Alasan membuka kunci", 300);
  const r = await k.db.query(
    "UPDATE pengguna SET gagal_login = 0, terkunci_sampai = NULL WHERE id = $1 RETURNING login_id", [id]);
  if (!r.rowCount) throw new Salah("Akun tidak ditemukan.");
  await catat(k, "akun.buka_kunci", "pengguna", id, { loginId: r.rows[0].login_id }, undefined, a);
}

/** Pilihan peran fungsional untuk formulir hak akses. */
export async function pilihanPeranFungsional(k: Ktx) {
  await wajibIzin(k, "akun.kelola");
  return (await k.db.query("SELECT kode, nama, deskripsi FROM peran_fungsional WHERE aktif ORDER BY nama")).rows as { kode: string; nama: string; deskripsi: string | null }[];
}

/** Jejak audit terkait satu akun (tindakan terhadap akun dan oleh akun itu). Baca saja. */
export async function riwayatAkun(k: Ktx, id: string) {
  await wajibIzin(k, "akun.kelola");
  return (await k.db.query(
    `SELECT waktu, login_id, aksi, hasil, alasan FROM audit_log
     WHERE (entitas = 'pengguna' AND entitas_id = $1) OR pengguna_id = $2::uuid
     ORDER BY waktu DESC LIMIT 30`, [id, id])).rows;
}
