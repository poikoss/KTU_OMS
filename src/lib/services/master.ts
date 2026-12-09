import { Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { cakupanGudang, punya } from "../izin";
import { catat, opsTeks, semuaLokasi, wajibIzin, wajibTeks, type Ktx } from "./konteks";

// Daftar ringan untuk pilihan di formulir. Data induk L1/L2 (vendor = L3).
export async function pilihan(k: Ktx) {
  // Berurutan: satu koneksi transaksi tidak boleh menjalankan kueri bersamaan (pg@9 menolaknya).
  const site = await k.db.query("SELECT id, kode, nama FROM site WHERE aktif ORDER BY nama");
  const gudang = await k.db.query("SELECT g.id, g.kode, g.nama, g.site_id, s.nama AS site FROM gudang g JOIN site s ON s.id = g.site_id WHERE g.aktif ORDER BY s.nama, g.nama");
  const satuan = await k.db.query("SELECT id, kode, nama FROM satuan WHERE aktif ORDER BY kode");
  const kategori = await k.db.query("SELECT id, nama FROM kategori WHERE aktif ORDER BY nama");
  return { site: site.rows, gudang: gudang.rows, satuan: satuan.rows, kategori: kategori.rows };
}

export async function pilihanBarang(k: Ktx) {
  return (await k.db.query(
    `SELECT b.id, b.kode, b.nama, b.part_number, s.kode AS satuan FROM barang b JOIN satuan s ON s.id = b.satuan_id WHERE b.aktif ORDER BY b.nama`)).rows;
}

export async function pilihanVendor(k: Ktx) {
  if (!punya(k.u, "vendor.lihat")) return [];
  return (await k.db.query("SELECT id, kode, nama FROM vendor WHERE aktif ORDER BY nama")).rows;
}

export async function pilihanDriver(k: Ktx) {
  return (await k.db.query("SELECT id, nomor_karyawan, nama, jabatan FROM karyawan WHERE status_aktif = 'AKTIF' ORDER BY nama")).rows;
}

// ---------------------------------------------------------------- umum
export const PER_HALAMAN = 25;
export interface Halaman<T> { baris: T[]; total: number; hal: number; perHalaman: number }
type R = Record<string, string>;

/** Nomor halaman dari query string (mulai 1); nilai aneh dianggap halaman 1. */
export function nomorHalaman(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 10_000) : 1;
}
async function berhalaman<T>(k: Ktx, sql: string, p: unknown[], hal: number): Promise<Halaman<T>> {
  const r = await k.db.query(`SELECT x.*, count(*) OVER () AS total_baris FROM (${sql}) x LIMIT ${PER_HALAMAN} OFFSET ${(hal - 1) * PER_HALAMAN}`, p);
  const total = r.rows.length ? Number(r.rows[0].total_baris) : hal > 1 ? Number((await k.db.query(`SELECT count(*) AS n FROM (${sql}) x`, p)).rows[0].n) : 0;
  return { baris: r.rows as T[], total, hal, perHalaman: PER_HALAMAN };
}
const status = (v?: string) => (v === "AKTIF" ? true : v === "NONAKTIF" ? false : null);
const cari = (v?: string) => v?.trim().slice(0, 100) || null;

/** Status aktif hanya diubah lewat fungsi aktifkan/nonaktifkan agar alasan & pemeriksaannya tercatat. */
function wajibAlasan(alasan: string | null | undefined) {
  return wajibTeks(alasan, "Alasan", 300);
}
function tolakBilaDipakai(label: string, pemakaian: [string, number][]) {
  const dipakai = pemakaian.filter(([, n]) => n > 0);
  if (dipakai.length) throw new Salah(`${label} belum bisa dinonaktifkan karena masih dipakai: ${dipakai.map(([t, n]) => `${n} ${t}`).join(", ")}. Selesaikan atau pindahkan dulu.`);
}
/**
 * Pemakaian data induk dihitung atas SEMUA dokumen lewat fungsi database (SECURITY DEFINER), bukan baris
 * yang kebetulan terlihat pengguna: tabel transaksi ber-RLS per site, sedangkan cek penonaktifan harus utuh.
 */
async function pemakaian(k: Ktx, jenis: "barang" | "site" | "gudang" | "vendor", id: string): Promise<Record<string, number>> {
  const r = (await k.db.query("SELECT pemakaian_data_induk($1, $2) AS j", [jenis, id])).rows[0].j as Record<string, unknown>;
  return Object.fromEntries(Object.entries(r).map(([a, v]) => [a, Number(v)]));
}
async function hitung(k: Ktx, sql: string, p: unknown[]): Promise<number> {
  return Number((await k.db.query(sql, p)).rows[0].n);
}

// ---------------------------------------------------------------- barang
export async function daftarBarang(k: Ktx, f: { cari?: string; kategoriId?: string; satuanId?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "master.lihat");
  return berhalaman<R>(k,
    `SELECT b.id, b.kode, b.nama, b.part_number, b.merk, b.aktif, b.posisi_rak, s.kode AS satuan, kt.nama AS kategori,
            (SELECT string_agg(kode_lama, ', ') FROM barang_kode_lama WHERE barang_id = b.id) AS kode_lama
     FROM barang b JOIN satuan s ON s.id = b.satuan_id LEFT JOIN kategori kt ON kt.id = b.kategori_id
     WHERE ($1::text IS NULL OR b.nama ILIKE '%'||$1||'%' OR b.kode ILIKE '%'||$1||'%' OR b.part_number ILIKE '%'||$1||'%' OR b.merk ILIKE '%'||$1||'%'
            OR EXISTS (SELECT 1 FROM barang_kode_lama x WHERE x.barang_id = b.id AND x.kode_lama ILIKE '%'||$1||'%'))
       AND ($2::uuid IS NULL OR b.kategori_id = $2) AND ($3::uuid IS NULL OR b.satuan_id = $3) AND ($4::boolean IS NULL OR b.aktif = $4)
     ORDER BY b.aktif DESC, b.nama, b.kode`,
    [cari(f.cari), f.kategoriId || null, f.satuanId || null, status(f.status)], nomorHalaman(f.hal));
}

/** Pemakaian barang di transaksi; dipakai untuk mengunci satuan dan memeriksa penonaktifan. */
async function pemakaianBarang(k: Ktx, id: string) {
  const n = await pemakaian(k, "barang", id);
  n.total = n.mutasi + n.pr + n.po + n.penawaran + n.sj;
  return n;
}

export async function detailBarang(k: Ktx, id: string) {
  await wajibIzin(k, "master.lihat");
  const b = (await k.db.query(
    `SELECT b.*, s.kode AS satuan, s.nama AS satuan_nama, kt.nama AS kategori, p.nama_tampil AS pembuat
     FROM barang b JOIN satuan s ON s.id = b.satuan_id LEFT JOIN kategori kt ON kt.id = b.kategori_id LEFT JOIN pengguna_nama p ON p.id = b.dibuat_oleh
     WHERE b.id = $1`, [id])).rows[0];
  if (!b) return null;
  const kodeLama = (await k.db.query("SELECT * FROM barang_kode_lama WHERE barang_id = $1 ORDER BY dibuat_pada", [id])).rows;
  const pemakaian = await pemakaianBarang(k, id);
  // Sisa stok per gudang hanya untuk pemegang stok.lihat, sesuai cakupannya (RLS ikut menyaring).
  let stok: R[] | null = null;
  if (punya(k.u, "stok.lihat")) {
    const c = cakupanGudang(k.u, "stok.lihat", await semuaLokasi(k.db));
    stok = (await k.db.query(
      `SELECT g.nama AS gudang, ss.saldo, ss.terakhir FROM stok_saldo ss JOIN gudang g ON g.id = ss.gudang_id
       WHERE ss.barang_id = $1 AND ($2::uuid[] IS NULL OR ss.gudang_id = ANY($2)) ORDER BY g.nama`, [id, c === "SEMUA" ? null : c])).rows;
  }
  const riwayat = punya(k.u, "audit.lihat") ? (await k.db.query(
    "SELECT id, waktu, login_id, aksi, alasan FROM audit_log WHERE entitas = 'barang' AND entitas_id = $1 ORDER BY id DESC LIMIT 20", [id])).rows : null;
  return { ...b, kodeLama, pemakaian, stok, riwayat };
}

export interface InputBarang {
  nama: string; partNumber?: string | null; merk?: string | null; kategoriId?: string | null; satuanId: string;
  posisiRak?: string | null; batasMin?: number | null; batasRop?: number | null; batasMax?: number | null;
}

function angkaOps(v: unknown, label: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Salah(`${label} harus angka 0 atau lebih.`);
  return n;
}

export async function simpanBarang(k: Ktx, id: string | null, i: InputBarang): Promise<string> {
  await wajibIzin(k, "master.kelola");
  if (!i.satuanId) throw new Salah("Pilih satuan.");
  const nama = wajibTeks(i.nama, "Nama barang", 200), pn = opsTeks(i.partNumber, 100), merk = opsTeks(i.merk, 80);
  const min = angkaOps(i.batasMin, "Batas minimum"), rop = angkaOps(i.batasRop, "Batas pesan ulang"), max = angkaOps(i.batasMax, "Batas maksimum");
  if (min !== null && max !== null && min > max) throw new Salah("Batas minimum tidak boleh lebih besar dari batas maksimum.");
  if (rop !== null && max !== null && rop > max) throw new Salah("Batas pesan ulang tidak boleh lebih besar dari batas maksimum.");
  const sat = (await k.db.query("SELECT aktif FROM satuan WHERE id = $1", [i.satuanId])).rows[0];
  if (!sat) throw new Salah("Satuan tidak ditemukan.");
  if (i.kategoriId && !(await k.db.query("SELECT 1 FROM kategori WHERE id = $1", [i.kategoriId])).rowCount) throw new Salah("Kategori tidak ditemukan.");
  if (pn) {
    const kembar = (await k.db.query(
      "SELECT kode, nama FROM barang WHERE lower(part_number) = lower($1) AND lower(coalesce(merk,'')) = lower(coalesce($2,'')) AND ($3::uuid IS NULL OR id <> $3) LIMIT 1",
      [pn, merk, id])).rows[0];
    if (kembar) throw new Salah(`Part number ${pn}${merk ? ` merk ${merk}` : ""} sudah terdaftar sebagai ${kembar.kode} "${kembar.nama}".`);
  }
  const v = [nama, pn, merk, i.kategoriId || null, i.satuanId, opsTeks(i.posisiRak, 40), min, rop, max];
  if (!id) {
    if (!sat.aktif) throw new Salah("Satuan ini sudah nonaktif. Pilih satuan lain.");
    const kode = (await nomorBaru(k.db, "BRG", "0000")).replace("BRG-0-", "BRG-");
    const r = await k.db.query(
      `INSERT INTO barang (kode, nama, part_number, merk, kategori_id, satuan_id, posisi_rak, batas_min, batas_rop, batas_max, dibuat_oleh)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [kode, ...v, k.u.id]);
    await catat(k, "barang.buat", "barang", r.rows[0].id, { kode, ...i });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT * FROM barang WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Barang tidak ditemukan.");
  // Mengganti satuan barang yang sudah bertransaksi akan mengubah arti semua jumlah lama.
  if (lama.satuan_id !== i.satuanId && (await pemakaianBarang(k, id)).total > 0)
    throw new Salah("Satuan tidak bisa diganti karena barang ini sudah dipakai di transaksi. Buat barang baru bila satuannya memang berbeda.");
  await k.db.query(
    `UPDATE barang SET nama=$2, part_number=$3, merk=$4, kategori_id=$5, satuan_id=$6, posisi_rak=$7, batas_min=$8, batas_rop=$9, batas_max=$10 WHERE id=$1`, [id, ...v]);
  await catat(k, "barang.ubah", "barang", id, i, lama);
  return id;
}

export async function aturAktifBarang(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibIzin(k, "master.kelola");
  const a = wajibAlasan(alasan);
  const b = (await k.db.query("SELECT b.aktif, s.aktif AS satuan_aktif FROM barang b JOIN satuan s ON s.id = b.satuan_id WHERE b.id = $1 FOR UPDATE OF b", [id])).rows[0];
  if (!b) throw new Salah("Barang tidak ditemukan.");
  if (b.aktif === aktif) return;
  if (!aktif) {
    const p = await pemakaianBarang(k, id);
    tolakBilaDipakai("Barang", [["gudang dengan sisa stok", p.gudang_bersaldo], ["baris PO terbuka", p.po_terbuka], ["baris surat jalan belum selesai", p.sj_terbuka], ["baris permintaan menunggu", p.pr_terbuka]]);
  } else if (!b.satuan_aktif) throw new Salah("Aktifkan dulu satuannya sebelum mengaktifkan barang ini.");
  await k.db.query("UPDATE barang SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "barang.aktifkan" : "barang.nonaktifkan", "barang", id, { aktif }, { aktif: b.aktif }, a);
}

export async function tambahKodeLama(k: Ktx, barangId: string, kodeLama: string, sumber: string, catatan?: string | null) {
  await wajibIzin(k, "master.kelola");
  const kl = wajibTeks(kodeLama, "Kode lama", 60), sb = wajibTeks(sumber, "Sumber", 80);
  if (!(await k.db.query("SELECT 1 FROM barang WHERE id = $1", [barangId])).rowCount) throw new Salah("Barang tidak ditemukan.");
  const ada = (await k.db.query("SELECT b.nama FROM barang_kode_lama x JOIN barang b ON b.id = x.barang_id WHERE x.kode_lama = $1 AND x.sumber = $2", [kl, sb])).rows[0];
  if (ada) throw new Salah(`Kode lama ini sudah dipetakan ke "${ada.nama}".`);
  await k.db.query("INSERT INTO barang_kode_lama (barang_id, kode_lama, sumber, catatan) VALUES ($1,$2,$3,$4)", [barangId, kl, sb, opsTeks(catatan)]);
  await catat(k, "barang.kode_lama.tambah", "barang", barangId, { kodeLama: kl, sumber: sb });
}

// ---------------------------------------------------------------- site
const KODE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
function wajibKode(v: string | null | undefined): string {
  const kode = wajibTeks(v, "Kode", 20).toUpperCase();
  if (!KODE.test(kode)) throw new Salah("Kode hanya boleh huruf, angka, dan tanda minus (maks. 20), tanpa spasi.");
  return kode;
}

export async function daftarSite(k: Ktx, f: { cari?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "master.lihat");
  return berhalaman<R>(k,
    `SELECT s.*, (SELECT count(*) FROM gudang g WHERE g.site_id = s.id AND g.aktif) AS gudang_aktif,
            (pemakaian_data_induk('site', s.id)->>'karyawan_aktif')::int AS karyawan_aktif
     FROM site s WHERE ($1::text IS NULL OR s.nama ILIKE '%'||$1||'%' OR s.kode ILIKE '%'||$1||'%') AND ($2::boolean IS NULL OR s.aktif = $2)
     ORDER BY s.aktif DESC, s.nama`, [cari(f.cari), status(f.status)], nomorHalaman(f.hal));
}

async function pemakaianSite(k: Ktx, id: string) {
  return pemakaian(k, "site", id);
}

export async function detailSite(k: Ktx, id: string) {
  await wajibIzin(k, "master.lihat");
  const s = (await k.db.query("SELECT * FROM site WHERE id = $1", [id])).rows[0];
  if (!s) return null;
  const gudang = (await k.db.query("SELECT id, kode, nama, aktif FROM gudang WHERE site_id = $1 ORDER BY aktif DESC, nama", [id])).rows;
  return { ...s, gudang, pemakaian: await pemakaianSite(k, id) };
}

export async function simpanSite(k: Ktx, id: string | null, i: { kode?: string; nama: string }): Promise<string> {
  await wajibIzin(k, "master.kelola");
  const nama = wajibTeks(i.nama, "Nama", 120);
  if (!id) {
    const kode = wajibKode(i.kode);
    const r = await k.db.query("INSERT INTO site (kode, nama) VALUES ($1,$2) RETURNING id", [kode, nama]);
    await catat(k, "site.buat", "site", r.rows[0].id, { kode, nama });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT * FROM site WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Site tidak ditemukan.");
  await k.db.query("UPDATE site SET nama = $2 WHERE id = $1", [id, nama]);
  await catat(k, "site.ubah", "site", id, { nama }, { nama: lama.nama });
  return id;
}

export async function aturAktifSite(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibIzin(k, "master.kelola");
  const a = wajibAlasan(alasan);
  const s = (await k.db.query("SELECT aktif FROM site WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!s) throw new Salah("Site tidak ditemukan.");
  if (s.aktif === aktif) return;
  if (!aktif) {
    const p = await pemakaianSite(k, id);
    tolakBilaDipakai("Site", [["gudang aktif", p.gudang_aktif], ["karyawan aktif", p.karyawan_aktif], ["permintaan menunggu", p.pr_terbuka], ["PO terbuka", p.po_terbuka], ["surat jalan belum selesai", p.sj_terbuka]]);
  }
  await k.db.query("UPDATE site SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "site.aktifkan" : "site.nonaktifkan", "site", id, { aktif }, { aktif: s.aktif }, a);
}

// ---------------------------------------------------------------- gudang
export async function daftarGudang(k: Ktx, f: { cari?: string; siteId?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "master.lihat");
  return berhalaman<R>(k,
    `SELECT g.*, s.nama AS site, s.aktif AS site_aktif,
            (SELECT count(*) FROM stok_saldo ss WHERE ss.gudang_id = g.id AND ss.saldo <> 0) AS posisi_bersaldo
     FROM gudang g JOIN site s ON s.id = g.site_id
     WHERE ($1::text IS NULL OR g.nama ILIKE '%'||$1||'%' OR g.kode ILIKE '%'||$1||'%') AND ($2::uuid IS NULL OR g.site_id = $2) AND ($3::boolean IS NULL OR g.aktif = $3)
     ORDER BY g.aktif DESC, s.nama, g.nama`, [cari(f.cari), f.siteId || null, status(f.status)], nomorHalaman(f.hal));
}

async function pemakaianGudang(k: Ktx, id: string) {
  return pemakaian(k, "gudang", id);
}

export async function detailGudang(k: Ktx, id: string) {
  await wajibIzin(k, "master.lihat");
  const g = (await k.db.query("SELECT g.*, s.nama AS site, s.kode AS site_kode, s.aktif AS site_aktif FROM gudang g JOIN site s ON s.id = g.site_id WHERE g.id = $1", [id])).rows[0];
  if (!g) return null;
  return { ...g, pemakaian: await pemakaianGudang(k, id) };
}

export async function simpanGudang(k: Ktx, id: string | null, i: { siteId: string; kode?: string; nama: string }): Promise<string> {
  await wajibIzin(k, "master.kelola");
  if (!i.siteId) throw new Salah("Pilih site.");
  const nama = wajibTeks(i.nama, "Nama", 120);
  const site = (await k.db.query("SELECT aktif FROM site WHERE id = $1", [i.siteId])).rows[0];
  if (!site) throw new Salah("Site tidak ditemukan.");
  if (!id) {
    if (!site.aktif) throw new Salah("Site ini nonaktif. Aktifkan site dulu atau pilih site lain.");
    const kode = wajibKode(i.kode);
    const r = await k.db.query("INSERT INTO gudang (site_id, kode, nama) VALUES ($1,$2,$3) RETURNING id", [i.siteId, kode, nama]);
    await catat(k, "gudang.buat", "gudang", r.rows[0].id, { siteId: i.siteId, kode, nama });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT * FROM gudang WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Gudang tidak ditemukan.");
  if (lama.site_id !== i.siteId) {
    // Memindah gudang ke site lain mengubah cakupan akses atas riwayat stok & dokumen lamanya.
    const p = await pemakaianGudang(k, id);
    if (p.mutasi || p.penerimaan || p.peran) throw new Salah("Site gudang tidak bisa dipindah karena gudang ini sudah punya riwayat stok, penerimaan, atau penugasan peran. Buat gudang baru di site tujuan.");
    if (!site.aktif) throw new Salah("Site tujuan nonaktif.");
  }
  await k.db.query("UPDATE gudang SET nama = $2, site_id = $3 WHERE id = $1", [id, nama, i.siteId]);
  await catat(k, "gudang.ubah", "gudang", id, { nama, siteId: i.siteId }, { nama: lama.nama, siteId: lama.site_id });
  return id;
}

export async function aturAktifGudang(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibIzin(k, "master.kelola");
  const a = wajibAlasan(alasan);
  const g = (await k.db.query("SELECT g.aktif, s.aktif AS site_aktif FROM gudang g JOIN site s ON s.id = g.site_id WHERE g.id = $1 FOR UPDATE OF g", [id])).rows[0];
  if (!g) throw new Salah("Gudang tidak ditemukan.");
  if (g.aktif === aktif) return;
  if (!aktif) {
    const p = await pemakaianGudang(k, id);
    tolakBilaDipakai("Gudang", [["barang dengan sisa stok", p.posisi_bersaldo], ["surat jalan belum selesai", p.sj_terbuka], ["koreksi stok menunggu", p.koreksi_menunggu], ["PO terbuka", p.po_terbuka]]);
  } else if (!g.site_aktif) throw new Salah("Aktifkan dulu site-nya sebelum mengaktifkan gudang ini.");
  await k.db.query("UPDATE gudang SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "gudang.aktifkan" : "gudang.nonaktifkan", "gudang", id, { aktif }, { aktif: g.aktif }, a);
}

// ---------------------------------------------------------------- satuan & kategori
export async function daftarSatuan(k: Ktx, f: { cari?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "master.lihat");
  return berhalaman<R>(k,
    `SELECT s.*, (SELECT count(*) FROM barang b WHERE b.satuan_id = s.id) AS jumlah_barang,
            (SELECT count(*) FROM barang b WHERE b.satuan_id = s.id AND b.aktif) AS barang_aktif
     FROM satuan s WHERE ($1::text IS NULL OR s.kode ILIKE '%'||$1||'%' OR s.nama ILIKE '%'||$1||'%') AND ($2::boolean IS NULL OR s.aktif = $2)
     ORDER BY s.aktif DESC, s.kode`, [cari(f.cari), status(f.status)], nomorHalaman(f.hal));
}
export async function detailSatuan(k: Ktx, id: string) {
  await wajibIzin(k, "master.lihat");
  return (await k.db.query(
    `SELECT s.*, (SELECT count(*) FROM barang b WHERE b.satuan_id = s.id) AS jumlah_barang,
            (SELECT count(*) FROM barang b WHERE b.satuan_id = s.id AND b.aktif) AS barang_aktif FROM satuan s WHERE s.id = $1`, [id])).rows[0] ?? null;
}
export async function simpanSatuan(k: Ktx, id: string | null, i: { kode?: string; nama: string }): Promise<string> {
  await wajibIzin(k, "master.kelola");
  const nama = wajibTeks(i.nama, "Nama", 60);
  if (!id) {
    const kode = wajibKode(i.kode);
    const r = await k.db.query("INSERT INTO satuan (kode, nama) VALUES ($1,$2) RETURNING id", [kode, nama]);
    await catat(k, "satuan.buat", "satuan", r.rows[0].id, { kode, nama });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT * FROM satuan WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Satuan tidak ditemukan.");
  await k.db.query("UPDATE satuan SET nama = $2 WHERE id = $1", [id, nama]);
  await catat(k, "satuan.ubah", "satuan", id, { nama }, { nama: lama.nama });
  return id;
}
export async function aturAktifSatuan(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibIzin(k, "master.kelola");
  const a = wajibAlasan(alasan);
  const s = (await k.db.query("SELECT aktif FROM satuan WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!s) throw new Salah("Satuan tidak ditemukan.");
  if (s.aktif === aktif) return;
  if (!aktif) tolakBilaDipakai("Satuan", [["barang aktif", await hitung(k, "SELECT count(*) AS n FROM barang WHERE satuan_id = $1 AND aktif", [id])]]);
  await k.db.query("UPDATE satuan SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "satuan.aktifkan" : "satuan.nonaktifkan", "satuan", id, { aktif }, { aktif: s.aktif }, a);
}

export async function daftarKategori(k: Ktx, f: { cari?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "master.lihat");
  return berhalaman<R>(k,
    `SELECT kt.*, (SELECT count(*) FROM barang b WHERE b.kategori_id = kt.id) AS jumlah_barang,
            (SELECT count(*) FROM barang b WHERE b.kategori_id = kt.id AND b.aktif) AS barang_aktif
     FROM kategori kt WHERE ($1::text IS NULL OR kt.nama ILIKE '%'||$1||'%') AND ($2::boolean IS NULL OR kt.aktif = $2)
     ORDER BY kt.aktif DESC, kt.nama`, [cari(f.cari), status(f.status)], nomorHalaman(f.hal));
}
export async function detailKategori(k: Ktx, id: string) {
  await wajibIzin(k, "master.lihat");
  return (await k.db.query(
    `SELECT kt.*, (SELECT count(*) FROM barang b WHERE b.kategori_id = kt.id) AS jumlah_barang,
            (SELECT count(*) FROM barang b WHERE b.kategori_id = kt.id AND b.aktif) AS barang_aktif FROM kategori kt WHERE kt.id = $1`, [id])).rows[0] ?? null;
}
export async function simpanKategori(k: Ktx, id: string | null, i: { nama: string }): Promise<string> {
  await wajibIzin(k, "master.kelola");
  const nama = wajibTeks(i.nama, "Nama", 80);
  const kembar = (await k.db.query("SELECT 1 FROM kategori WHERE lower(nama) = lower($1) AND ($2::uuid IS NULL OR id <> $2)", [nama, id])).rowCount;
  if (kembar) throw new Salah(`Kategori "${nama}" sudah ada.`);
  if (!id) {
    const r = await k.db.query("INSERT INTO kategori (nama) VALUES ($1) RETURNING id", [nama]);
    await catat(k, "kategori.buat", "kategori", r.rows[0].id, { nama });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT * FROM kategori WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Kategori tidak ditemukan.");
  await k.db.query("UPDATE kategori SET nama = $2 WHERE id = $1", [id, nama]);
  await catat(k, "kategori.ubah", "kategori", id, { nama }, { nama: lama.nama });
  return id;
}
/** Kategori hanya pengelompokan: boleh dinonaktifkan walau dipakai; barang lama tetap memegang kategorinya. */
export async function aturAktifKategori(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibIzin(k, "master.kelola");
  const a = wajibAlasan(alasan);
  const s = (await k.db.query("SELECT aktif FROM kategori WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!s) throw new Salah("Kategori tidak ditemukan.");
  if (s.aktif === aktif) return;
  await k.db.query("UPDATE kategori SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "kategori.aktifkan" : "kategori.nonaktifkan", "kategori", id, { aktif }, { aktif: s.aktif }, a);
}

// ---------------------------------------------------------------- vendor (L3)
/** Vendor dikelola Admin (master.kelola) atau Purchasing (po.buat). */
async function wajibKelolaVendor(k: Ktx) {
  if (!punya(k.u, "master.kelola") && !punya(k.u, "po.buat")) await wajibIzin(k, "master.kelola");
}

export async function daftarVendor(k: Ktx, f: { cari?: string; status?: string; hal?: number } = {}) {
  await wajibIzin(k, "vendor.lihat");
  return berhalaman<R>(k,
    `SELECT v.id, v.kode, v.nama, v.kontak, v.telepon, v.aktif, (u.j->>'po')::int AS jumlah_po, (u.j->>'po_terbuka')::int AS po_terbuka
     FROM vendor v CROSS JOIN LATERAL (SELECT pemakaian_data_induk('vendor', v.id) AS j) u
     WHERE ($1::text IS NULL OR v.nama ILIKE '%'||$1||'%' OR v.kode ILIKE '%'||$1||'%' OR v.kontak ILIKE '%'||$1||'%' OR v.telepon ILIKE '%'||$1||'%')
       AND ($2::boolean IS NULL OR v.aktif = $2)
     ORDER BY v.aktif DESC, v.nama`, [cari(f.cari), status(f.status)], nomorHalaman(f.hal));
}

export async function detailVendor(k: Ktx, id: string) {
  await wajibIzin(k, "vendor.lihat");
  const v = (await k.db.query("SELECT * FROM vendor WHERE id = $1", [id])).rows[0];
  if (!v) return null;
  const r = await pemakaian(k, "vendor", id);
  const po = punya(k.u, "po.lihat") ? (await k.db.query(
    "SELECT po.id, po.nomor, po.tanggal, po.status, s.nama AS site FROM po JOIN site s ON s.id = po.site_tujuan_id WHERE po.vendor_id = $1 ORDER BY po.dibuat_pada DESC LIMIT 10", [id])).rows : null;
  return { ...v, jumlahPo: Number(r.po), poTerbuka: Number(r.po_terbuka), jumlahPenawaran: Number(r.penawaran), po };
}

export interface InputVendor { nama: string; kontak?: string | null; telepon?: string | null; email?: string | null; alamat?: string | null; catatan?: string | null }
function bersihVendor(i: InputVendor) {
  const email = opsTeks(i.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Salah("Format email vendor tidak benar.");
  const telepon = opsTeks(i.telepon, 40);
  if (telepon && !/^[0-9+()\-.\s]{5,40}$/.test(telepon)) throw new Salah("Nomor telepon hanya boleh angka, spasi, +, -, dan tanda kurung.");
  return { nama: wajibTeks(i.nama, "Nama vendor", 160), kontak: opsTeks(i.kontak, 200), telepon, email, alamat: opsTeks(i.alamat, 300), catatan: opsTeks(i.catatan, 500) };
}

export async function simpanVendor(k: Ktx, id: string | null, i: InputVendor): Promise<string> {
  await wajibKelolaVendor(k);
  const v = bersihVendor(i);
  const kembar = (await k.db.query("SELECT kode FROM vendor WHERE lower(nama) = lower($1) AND ($2::uuid IS NULL OR id <> $2)", [v.nama, id])).rows[0];
  if (kembar) throw new Salah(`Vendor "${v.nama}" sudah terdaftar (${kembar.kode}).`);
  const nilai = [v.nama, v.kontak, v.telepon, v.email, v.alamat, v.catatan];
  if (!id) {
    const kode = (await nomorBaru(k.db, "VND", "0000")).replace("VND-0-", "VND-");
    const r = await k.db.query("INSERT INTO vendor (kode, nama, kontak, telepon, email, alamat, catatan) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [kode, ...nilai]);
    await catat(k, "vendor.buat", "vendor", r.rows[0].id, { kode, ...v });
    return r.rows[0].id;
  }
  const lama = (await k.db.query("SELECT nama, kontak, telepon, email, alamat, catatan FROM vendor WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!lama) throw new Salah("Vendor tidak ditemukan.");
  await k.db.query("UPDATE vendor SET nama=$2, kontak=$3, telepon=$4, email=$5, alamat=$6, catatan=$7 WHERE id = $1", [id, ...nilai]);
  await catat(k, "vendor.ubah", "vendor", id, v, lama);
  return id;
}

export async function aturAktifVendor(k: Ktx, id: string, aktif: boolean, alasan: string) {
  await wajibKelolaVendor(k);
  const a = wajibAlasan(alasan);
  const v = (await k.db.query("SELECT aktif FROM vendor WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!v) throw new Salah("Vendor tidak ditemukan.");
  if (v.aktif === aktif) return;
  if (!aktif) tolakBilaDipakai("Vendor", [["PO terbuka", (await pemakaian(k, "vendor", id)).po_terbuka]]);
  await k.db.query("UPDATE vendor SET aktif = $2 WHERE id = $1", [id, aktif]);
  await catat(k, aktif ? "vendor.aktifkan" : "vendor.nonaktifkan", "vendor", id, { aktif }, { aktif: v.aktif }, a);
}

/** Gudang tempat pengguna boleh melakukan `izin` (untuk pilihan di formulir). */
export async function gudangUntuk(k: Ktx, izin: string) {
  const { bolehDiGudang } = await import("../izin");
  const r = await k.db.query("SELECT g.id, g.kode, g.nama, g.site_id, s.nama AS site FROM gudang g JOIN site s ON s.id = g.site_id WHERE g.aktif ORDER BY s.nama, g.nama");
  return r.rows.filter((g) => bolehDiGudang(k.u, izin, { gudangId: g.id, siteId: g.site_id })) as { id: string; kode: string; nama: string; site_id: string; site: string }[];
}
