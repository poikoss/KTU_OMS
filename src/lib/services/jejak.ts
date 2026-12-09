import { Salah } from "../galat";
import { wajibIzin, type Ktx } from "./konteks";

/*
 * Jejak audit (L3), hanya-baca. Sumbernya tabel audit_log yang ditulis oleh lib/audit.ts.
 * Tidak ada fungsi ubah/hapus: tabelnya juga dilindungi trigger dan hak akses database.
 */

export const PER_HALAMAN_AUDIT = 50;

/** Modul = awalan aksi (sebelum titik pertama). Label untuk tampilan; awalan yang tidak dikenal ditampilkan apa adanya. */
export const MODUL_AUDIT: Record<string, string> = {
  auth: "Masuk & keamanan", akses: "Penolakan akses", akun: "Akun & akses", penugasan: "Penugasan persetujuan",
  barang: "Barang", site: "Site", gudang: "Gudang", satuan: "Satuan", kategori: "Kategori", vendor: "Vendor",
  stok: "Stok", koreksi: "Koreksi stok", sj: "Surat jalan", pr: "Permintaan barang", penawaran: "Penawaran", po: "Purchase order",
  penerimaan: "Penerimaan barang", retur: "Retur", faktur: "Faktur", nota: "Nota kredit/debit",
  karyawan: "Karyawan", ritase: "Ritase", insentif: "Insentif", aturan: "Aturan", pengaturan: "Pengaturan", arahan: "Arahan manajemen",
  persetujuan: "Persetujuan", ekspor: "Ekspor data", impor: "Impor data", sistem: "Sistem (otomatis)",
};

// Disamarkan lagi saat dibaca (lapis kedua; penulisan sudah menyamarkan kunci rahasia).
const KUNCI_RAHASIA = /pass|secret|token|hash|otp|totp|cookie|sesi|session|mfa_secret|nik$|^nik|rekening|bpjs|tanggal_lahir|tempat_lahir/i;
export function samarkan(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(samarkan);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, KUNCI_RAHASIA.test(k) ? "[disembunyikan]" : samarkan(x)]));
  return v;
}

/**
 * ID login dari percobaan masuk dengan ID yang tidak dikenal bisa berisi password yang salah ketik.
 * Hanya dua huruf pertama yang ditampilkan, dan teks itu tidak ikut dicari.
 */
export function loginTampil(loginId: string | null, penggunaId: string | null): string | null {
  if (!loginId) return null;
  if (penggunaId) return loginId;
  return loginId.length <= 2 ? "••" : `${loginId.slice(0, 2)}•••`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const AKSI = /^[a-z_]+(\.[a-z_]+)*$/;

export interface SaringAudit { cari?: string; dari?: string; sampai?: string; pengguna?: string; modul?: string; aksi?: string; hasil?: string; hal?: number | string }

/** Mengurai saringan dari query string. Nilai tidak sah diabaikan dan dilaporkan, tidak ditebak. */
export function uraiSaringan(f: SaringAudit) {
  const peringatan: string[] = [];
  const tgl = (v: string | undefined, label: string) => {
    if (!v) return null;
    if (!TANGGAL.test(v) || Number.isNaN(Date.parse(v + "T00:00:00Z"))) { peringatan.push(`Tanggal ${label} tidak sah dan diabaikan.`); return null; }
    return v;
  };
  const dari = tgl(f.dari, "awal"), sampai = tgl(f.sampai, "akhir");
  let pengguna: string | null = null;
  if (f.pengguna) { if (UUID.test(f.pengguna)) pengguna = f.pengguna; else peringatan.push("Pilihan pengguna tidak sah dan diabaikan."); }
  let modul: string | null = null;
  if (f.modul) { if (/^[a-z_]+$/.test(f.modul)) modul = f.modul; else peringatan.push("Pilihan modul tidak sah dan diabaikan."); }
  let aksi: string | null = null;
  if (f.aksi) { if (AKSI.test(f.aksi) && f.aksi.length <= 60) aksi = f.aksi; else peringatan.push("Pilihan aksi tidak sah dan diabaikan."); }
  let hasil: string | null = null;
  if (f.hasil) { if (["BERHASIL", "DITOLAK", "GAGAL"].includes(f.hasil)) hasil = f.hasil; else peringatan.push("Pilihan hasil tidak sah dan diabaikan."); }
  const n = Math.floor(Number(f.hal ?? 1));
  const hal = Number.isFinite(n) && n >= 1 ? Math.min(n, 2000) : 1;
  const cari = f.cari?.trim().slice(0, 100) || null;
  const rentangTerbalik = !!(dari && sampai && dari > sampai);
  if (rentangTerbalik) peringatan.push("Tanggal awal lebih akhir dari tanggal akhir, jadi tidak ada catatan yang cocok.");
  return { cari, dari, sampai, pengguna, modul, aksi, hasil, hal, peringatan, rentangTerbalik };
}

export interface BarisAudit {
  id: string; waktu: string; pengguna_id: string | null; login_id: string | null; nama: string | null; peran: string | null;
  aksi: string; modul: string; entitas: string | null; entitas_id: string | null; hasil: string; alasan: string | null; ada_data: boolean;
}

/**
 * Daftar audit dengan saringan & halaman di server. Tidak menghitung seluruh tabel:
 * mengambil satu baris lebih untuk tahu ada halaman berikutnya.
 */
export async function cariAudit(k: Ktx, f: SaringAudit = {}) {
  await wajibIzin(k, "audit.lihat");
  const s = uraiSaringan(f);
  if (s.rentangTerbalik) return { baris: [] as BarisAudit[], adaBerikutnya: false, hal: s.hal, perHalaman: PER_HALAMAN_AUDIT, peringatan: s.peringatan };
  const r = await k.db.query(
    `SELECT a.id, a.waktu, a.pengguna_id, a.login_id, p.nama_tampil AS nama, p.peran_dasar AS peran, a.aksi, split_part(a.aksi, '.', 1) AS modul,
            a.entitas, a.entitas_id, a.hasil, a.alasan, (a.sebelum IS NOT NULL OR a.sesudah IS NOT NULL) AS ada_data
     FROM audit_log a LEFT JOIN pengguna p ON p.id = a.pengguna_id
     WHERE ($1::text IS NULL OR a.aksi ILIKE '%'||$1||'%' OR a.entitas ILIKE '%'||$1||'%' OR a.entitas_id ILIKE '%'||$1||'%' OR a.alasan ILIKE '%'||$1||'%'
            OR p.nama_tampil ILIKE '%'||$1||'%' OR (a.pengguna_id IS NOT NULL AND a.login_id ILIKE '%'||$1||'%'))
       AND ($2::date IS NULL OR a.waktu >= ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta'))
       AND ($3::date IS NULL OR a.waktu < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'))
       AND ($4::uuid IS NULL OR a.pengguna_id = $4)
       AND ($5::text IS NULL OR a.aksi LIKE $5 || '.%' OR a.aksi = $5)
       AND ($6::text IS NULL OR a.aksi = $6)
       AND ($7::text IS NULL OR a.hasil = $7)
     ORDER BY a.id DESC LIMIT $8 OFFSET $9`,
    [s.cari, s.dari, s.sampai, s.pengguna, s.modul, s.aksi, s.hasil, PER_HALAMAN_AUDIT + 1, (s.hal - 1) * PER_HALAMAN_AUDIT]);
  const baris = (r.rows as BarisAudit[]).map((x) => ({ ...x, login_id: loginTampil(x.login_id, x.pengguna_id) }));
  return { baris: baris.slice(0, PER_HALAMAN_AUDIT), adaBerikutnya: baris.length > PER_HALAMAN_AUDIT, hal: s.hal, perHalaman: PER_HALAMAN_AUDIT, peringatan: s.peringatan };
}

/** Pilihan untuk saringan: pengguna yang pernah tercatat, modul & aksi yang benar-benar ada di log. */
export async function pilihanAudit(k: Ktx) {
  await wajibIzin(k, "audit.lihat");
  // Berurutan: satu koneksi transaksi tidak boleh menjalankan kueri bersamaan (pg@9 menolaknya).
  const pengguna = await k.db.query("SELECT p.id, p.login_id, p.nama_tampil FROM pengguna p WHERE EXISTS (SELECT 1 FROM audit_log a WHERE a.pengguna_id = p.id) ORDER BY p.nama_tampil");
  const aksi = await k.db.query("SELECT DISTINCT aksi FROM audit_log ORDER BY aksi");
  const daftarAksi = aksi.rows.map((r) => r.aksi as string);
  const modul = [...new Set(daftarAksi.map((a) => a.split(".")[0]))].sort().map((m) => ({ nilai: m, label: MODUL_AUDIT[m] ?? m }));
  return { pengguna: pengguna.rows as { id: string; login_id: string; nama_tampil: string }[], modul, aksi: daftarAksi };
}

/** Tautan ke halaman catatan yang terdampak, hanya untuk entitas yang punya halaman. */
const HALAMAN_ENTITAS: Record<string, string> = {
  barang: "/data-induk/barang/", site: "/data-induk/site/", gudang: "/data-induk/gudang/", satuan: "/data-induk/satuan/", kategori: "/data-induk/kategori/",
  vendor: "/pembelian/vendor/", karyawan: "/karyawan/", karyawan_pribadi: "/karyawan/", pengguna: "/admin/akun/", surat_jalan: "/surat-jalan/",
  pr: "/pembelian/pr/", po: "/pembelian/po/", koreksi_stok: "/stok/koreksi/", impor_batch: "/admin/impor/", ritase: "/insentif/ritase/", insentif_periode: "/insentif/periode/",
};

export async function detailAudit(k: Ktx, idMentah: string) {
  await wajibIzin(k, "audit.lihat");
  if (!/^\d{1,18}$/.test(idMentah)) throw new Salah("Nomor catatan audit tidak sah.");
  const a = (await k.db.query(
    `SELECT a.*, p.nama_tampil AS nama, p.peran_dasar AS peran, split_part(a.aksi, '.', 1) AS modul
     FROM audit_log a LEFT JOIN pengguna p ON p.id = a.pengguna_id WHERE a.id = $1`, [idMentah])).rows[0];
  if (!a) return null;
  const terkait = a.entitas && a.entitas_id ? (await k.db.query(
    `SELECT a.id, a.waktu, a.aksi, a.hasil, a.login_id, a.pengguna_id FROM audit_log a
     WHERE a.entitas = $1 AND a.entitas_id = $2 AND a.id <> $3 ORDER BY a.id DESC LIMIT 10`, [a.entitas, a.entitas_id, a.id])).rows
    .map((x) => ({ ...x, login_id: loginTampil(x.login_id, x.pengguna_id) })) : [];
  const href = a.entitas && a.entitas_id && HALAMAN_ENTITAS[a.entitas] && UUID.test(a.entitas_id) ? HALAMAN_ENTITAS[a.entitas] + a.entitas_id : null;
  return {
    id: String(a.id), waktu: a.waktu, pengguna_id: a.pengguna_id, login_id: loginTampil(a.login_id, a.pengguna_id), loginDisamarkan: !!a.login_id && !a.pengguna_id,
    nama: a.nama, peran: a.peran, aksi: a.aksi, modul: a.modul, entitas: a.entitas, entitas_id: a.entitas_id, hasil: a.hasil, alasan: a.alasan,
    sebelum: samarkan(a.sebelum), sesudah: samarkan(a.sesudah), ip: a.ip, user_agent: a.user_agent, href, terkait,
  };
}
export type DetailAudit = NonNullable<Awaited<ReturnType<typeof detailAudit>>>;
