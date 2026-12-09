import { Salah } from "../galat";
import { punya } from "../izin";
import { catat, opsTeks, wajibIzin, wajibTeks, type Ktx } from "./konteks";
import { batasHal } from "../paginasi";

export interface InputKaryawan {
  nomorKaryawan?: string | null; nama: string; jabatan?: string | null; siteId?: string | null;
  statusKepegawaian?: string | null; statusAktif: "AKTIF" | "NONAKTIF"; tanggalMasuk?: string | null;
}

function bersih(i: InputKaryawan) {
  if (!["AKTIF", "NONAKTIF"].includes(i.statusAktif)) throw new Salah("Pilih status aktif.");
  return [opsTeks(i.nomorKaryawan, 40), wajibTeks(i.nama, "Nama", 120), opsTeks(i.jabatan, 120), i.siteId || null,
    opsTeks(i.statusKepegawaian, 60), i.statusAktif, i.tanggalMasuk || null];
}

export async function buatKaryawan(k: Ktx, i: InputKaryawan): Promise<string> {
  await wajibIzin(k, "karyawan.kelola");
  const r = await k.db.query(
    `INSERT INTO karyawan (nomor_karyawan, nama, jabatan, site_id, status_kepegawaian, status_aktif, tanggal_masuk)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, bersih(i));
  await catat(k, "karyawan.buat", "karyawan", r.rows[0].id, i);
  return r.rows[0].id;
}

export async function ubahKaryawan(k: Ktx, id: string, i: InputKaryawan): Promise<void> {
  await wajibIzin(k, "karyawan.kelola");
  const lama = (await k.db.query("SELECT * FROM karyawan WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Karyawan tidak ditemukan.");
  await k.db.query(
    `UPDATE karyawan SET nomor_karyawan=$2, nama=$3, jabatan=$4, site_id=$5, status_kepegawaian=$6, status_aktif=$7, tanggal_masuk=$8, diubah_pada=now() WHERE id=$1`,
    [id, ...bersih(i)]);
  await catat(k, "karyawan.ubah", "karyawan", id, i, lama);
}

export async function daftarKaryawan(k: Ktx, f: { cari?: string; siteId?: string; status?: string; halaman?: number }) {
  await wajibIzin(k, "karyawan.lihat");
  return (await k.db.query(
    `SELECT kr.*, count(*) OVER () AS total_baris, s.nama AS site, (SELECT login_id FROM pengguna_nama WHERE karyawan_id = kr.id) AS login_id
     FROM karyawan kr LEFT JOIN site s ON s.id = kr.site_id
     WHERE ($1::text IS NULL OR kr.nama ILIKE '%'||$1||'%' OR kr.nomor_karyawan ILIKE '%'||$1||'%' OR kr.jabatan ILIKE '%'||$1||'%')
       AND ($2::uuid IS NULL OR kr.site_id = $2) AND ($3::text IS NULL OR kr.status_aktif = $3)
     ORDER BY kr.nama ${batasHal(f.halaman, 500)}`, [f.cari?.trim() || null, f.siteId || null, f.status || null])).rows;
}

/** Angka ringkas daftar karyawan (tanpa data pribadi). */
export async function ringkasKaryawan(k: Ktx) {
  await wajibIzin(k, "karyawan.lihat");
  const r = (await k.db.query(
    `SELECT count(*) FILTER (WHERE status_aktif = 'AKTIF')::int AS aktif,
            count(*) FILTER (WHERE status_aktif = 'NONAKTIF')::int AS nonaktif,
            count(*) FILTER (WHERE status_aktif = 'AKTIF' AND site_id IS NULL)::int AS tanpa_site,
            count(*) FILTER (WHERE status_aktif = 'AKTIF' AND EXISTS (SELECT 1 FROM pengguna_nama p WHERE p.karyawan_id = kr.id AND p.aktif))::int AS berakun
     FROM karyawan kr`)).rows[0];
  return { aktif: r.aktif as number, nonaktif: r.nonaktif as number, tanpaSite: r.tanpa_site as number, berakun: r.berakun as number };
}

export async function detailKaryawan(k: Ktx, id: string) {
  await wajibIzin(k, "karyawan.lihat");
  const r = await k.db.query(
    `SELECT kr.*, s.nama AS site, p.id AS pengguna_id, p.login_id FROM karyawan kr LEFT JOIN site s ON s.id = kr.site_id
     LEFT JOIN pengguna_nama p ON p.karyawan_id = kr.id WHERE kr.id = $1`, [id]);
  return r.rows[0] ?? null;
}

const MASK = (s: string | null, awal = 4) => (s ? s.slice(0, awal) + "•".repeat(Math.max(0, s.length - awal)) : null);

/**
 * Data pribadi (L4). Default termasking; bila `buka` = true, nilai asli
 * dikembalikan dan pembukaannya dicatat di audit (DATA_CLASSIFICATION §3).
 */
export async function dataPribadi(k: Ktx, karyawanId: string, buka: boolean) {
  await wajibIzin(k, "karyawan.pribadi.lihat");
  const r = await k.db.query("SELECT * FROM karyawan_pribadi WHERE karyawan_id = $1", [karyawanId]);
  const d = r.rows[0];
  if (!d) return null;
  if (buka) {
    await catat(k, "karyawan.pribadi.buka", "karyawan_pribadi", karyawanId);
    return { ...d, termasking: false };
  }
  return {
    karyawan_id: d.karyawan_id, termasking: true,
    nik: MASK(d.nik, 6), alamat: d.alamat ? "••••••" : null, tempat_lahir: d.tempat_lahir ? "••••" : null,
    tanggal_lahir: d.tanggal_lahir ? "••••" : null, bank: d.bank, no_rekening: MASK(d.no_rekening, 3),
    no_bpjs_tk: MASK(d.no_bpjs_tk, 3), no_bpjs_kes: MASK(d.no_bpjs_kes, 3), diubah_pada: d.diubah_pada,
  };
}

export async function simpanDataPribadi(k: Ktx, karyawanId: string, i: Record<string, string | null>) {
  await wajibIzin(k, "karyawan.pribadi.kelola");
  const nik = opsTeks(i.nik, 20);
  if (nik && !/^\d{16}$/.test(nik)) throw new Salah("NIK harus 16 angka, tanpa spasi.");
  const v = [nik, opsTeks(i.alamat, 300), opsTeks(i.tempat_lahir, 80), i.tanggal_lahir || null, opsTeks(i.bank, 40), opsTeks(i.no_rekening, 40), opsTeks(i.no_bpjs_tk, 40), opsTeks(i.no_bpjs_kes, 40)];
  await k.db.query(
    `INSERT INTO karyawan_pribadi (karyawan_id, nik, alamat, tempat_lahir, tanggal_lahir, bank, no_rekening, no_bpjs_tk, no_bpjs_kes, diubah_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (karyawan_id) DO UPDATE SET nik=$2, alamat=$3, tempat_lahir=$4, tanggal_lahir=$5, bank=$6, no_rekening=$7, no_bpjs_tk=$8, no_bpjs_kes=$9, diubah_oleh=$10, diubah_pada=now()`,
    [karyawanId, ...v, k.u.id]);
  // Nilai L4 tidak ditulis ke audit; hanya fakta bahwa data diubah.
  await catat(k, "karyawan.pribadi.ubah", "karyawan_pribadi", karyawanId, { kolom: Object.keys(i).filter((x) => i[x]) });
}

export const bolehLihatPribadi = (k: Pick<Ktx, "u">) => punya(k.u, "karyawan.pribadi.lihat");
