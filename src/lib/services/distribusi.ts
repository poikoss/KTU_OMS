import { AksesDitolak, Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { bolehDiGudang, bolehDiSite, cakupanGudang, cakupanSite } from "../izin";
import { postMutasi } from "./stok";
import {
  catat, lokasiGudang, opsTeks, petaGudangSite, semuaLokasi, wajibIzin, wajibIzinGudang, wajibNonNegatif, wajibPositif, wajibTanggal, wajibTeks, type Ktx,
} from "./konteks";
import { batasHal } from "../paginasi";

// Status yang dipakai: DRAF → DIKIRIM → DITERIMA (atau DIBATALKAN).
// Langkah "Diperiksa"/"Diketahui" dari workbook belum diaktifkan: TERTUNDA Q-DIST-1/2.

export interface InputSJ {
  tanggal: string; gudangAsalId: string; siteTujuanId: string; tujuanKeterangan?: string | null; penerimaNama?: string | null;
  kendaraan?: string | null; driverKaryawanId?: string | null; driverNama?: string | null; catatan?: string | null;
  baris: { barangId: string; qty: number; noKoli?: string | null; keterangan?: string | null }[];
}

export async function buatSJ(k: Ktx, i: InputSJ): Promise<string> {
  await wajibIzinGudang(k, "sj.buat", i.gudangAsalId);
  const tanggal = wajibTanggal(i.tanggal);
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu barang yang dikirim.");
  const site = await k.db.query("SELECT 1 FROM site WHERE id = $1 AND aktif", [i.siteTujuanId]);
  if (!site.rowCount) throw new Salah("Pilih site tujuan.");
  let driverNama = opsTeks(i.driverNama, 120);
  if (i.driverKaryawanId) {
    const d = await k.db.query("SELECT nama FROM karyawan WHERE id = $1", [i.driverKaryawanId]);
    if (!d.rowCount) throw new Salah("Driver tidak ditemukan di data karyawan.");
    driverNama = d.rows[0].nama;
  }
  const nomor = await nomorBaru(k.db, "SJ", tanggal);
  const r = await k.db.query(
    `INSERT INTO surat_jalan (nomor, tanggal, gudang_asal_id, site_tujuan_id, tujuan_keterangan, penerima_nama, kendaraan, driver_karyawan_id, driver_nama, catatan, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [nomor, tanggal, i.gudangAsalId, i.siteTujuanId, opsTeks(i.tujuanKeterangan, 200), opsTeks(i.penerimaNama, 120), opsTeks(i.kendaraan, 60),
      i.driverKaryawanId || null, driverNama, opsTeks(i.catatan), k.u.id]);
  const id = r.rows[0].id;
  for (const b of i.baris) {
    await k.db.query("INSERT INTO surat_jalan_baris (surat_jalan_id, barang_id, qty_kirim, no_koli, keterangan) VALUES ($1,$2,$3,$4,$5)",
      [id, b.barangId, wajibPositif(b.qty, "Jumlah"), opsTeks(b.noKoli, 40), opsTeks(b.keterangan)]);
  }
  await catat(k, "sj.buat", "surat_jalan", id, { nomor, ...i });
  return id;
}

async function ambil(k: Ktx, id: string) {
  const r = await k.db.query("SELECT * FROM surat_jalan WHERE id = $1 FOR UPDATE", [id]);
  if (!r.rowCount) throw new Salah("Surat jalan tidak ditemukan.");
  return r.rows[0];
}

/** Kirim: barang keluar dari gudang asal (masuk ledger). */
export async function kirimSJ(k: Ktx, id: string): Promise<void> {
  const sj = await ambil(k, id);
  await wajibIzinGudang(k, "sj.buat", sj.gudang_asal_id);
  if (sj.status !== "DRAF") throw new Salah("Surat jalan ini sudah dikirim atau dibatalkan.");
  const baris = (await k.db.query("SELECT * FROM surat_jalan_baris WHERE surat_jalan_id = $1", [id])).rows;
  let n = 0;
  for (const b of baris) {
    await postMutasi(k, { nomor: `${sj.nomor}/${++n}`, jenis: "KELUAR", sumber: "SURAT_JALAN", gudangId: sj.gudang_asal_id, barangId: b.barang_id,
      qty: -Number(b.qty_kirim), tanggal: sj.tanggal, refTipe: "SURAT_JALAN", refId: id, noDokumen: sj.nomor, pihak: sj.penerima_nama });
  }
  await k.db.query("UPDATE surat_jalan SET status = 'DIKIRIM', dikirim_oleh = $2, dikirim_pada = now() WHERE id = $1", [id, k.u.id]);
  await catat(k, "sj.kirim", "surat_jalan", id, { status: "DIKIRIM" }, { status: "DRAF" });
}

/** Konfirmasi diterima di site, dengan jumlah yang benar-benar diterima per barang. */
export async function terimaSJ(k: Ktx, id: string, i: { catatan?: string | null; baris: { barisId: string; qtyTerima: number }[] }): Promise<void> {
  const sj = await ambil(k, id);
  if (!bolehDiSite(k.u, "sj.terima", sj.site_tujuan_id, await petaGudangSite(k.db))) {
    throw new AksesDitolak("Anda tidak bertugas menerima kiriman di site tujuan ini.", "sj.terima");
  }
  if (sj.status !== "DIKIRIM") throw new Salah("Hanya surat jalan yang sudah dikirim yang bisa dikonfirmasi diterima.");
  if (sj.dibuat_oleh === k.u.id || sj.dikirim_oleh === k.u.id) {
    throw new AksesDitolak("Pembuat/pengirim surat jalan tidak bisa sekaligus mengonfirmasi penerimaannya.", "sj.rangkap");
  }
  const baris = (await k.db.query("SELECT * FROM surat_jalan_baris WHERE surat_jalan_id = $1", [id])).rows;
  let selisih = false;
  for (const b of baris) {
    const x = i.baris.find((y) => y.barisId === b.id);
    const q = wajibNonNegatif(x?.qtyTerima ?? b.qty_kirim, "Jumlah diterima");
    if (q !== Number(b.qty_kirim)) selisih = true;
    await k.db.query("UPDATE surat_jalan_baris SET qty_terima = $2 WHERE id = $1", [b.id, q]);
  }
  if (selisih && !i.catatan?.trim()) throw new Salah("Jumlah diterima berbeda dari yang dikirim. Tulis keterangan selisihnya.");
  await k.db.query("UPDATE surat_jalan SET status = 'DITERIMA', diterima_oleh = $2, diterima_pada = now(), catatan_terima = $3 WHERE id = $1", [id, k.u.id, opsTeks(i.catatan)]);
  await catat(k, "sj.terima", "surat_jalan", id, { status: "DITERIMA", selisih, baris: i.baris }, { status: "DIKIRIM" });
}

/** Batalkan surat jalan yang belum dikirim. */
export async function batalSJ(k: Ktx, id: string, alasan: string): Promise<void> {
  const sj = await ambil(k, id);
  await wajibIzinGudang(k, "sj.buat", sj.gudang_asal_id);
  if (sj.status !== "DRAF") throw new Salah("Surat jalan yang sudah dikirim tidak bisa dibatalkan di sini.");
  const a = wajibTeks(alasan, "Alasan pembatalan");
  await k.db.query("UPDATE surat_jalan SET status = 'DIBATALKAN', dibatalkan_oleh = $2, alasan_batal = $3 WHERE id = $1", [id, k.u.id, a]);
  await catat(k, "sj.batal", "surat_jalan", id, { status: "DIBATALKAN" }, { status: "DRAF" }, a);
}

async function cakupanSJ(k: Ktx): Promise<[string[] | null, string[] | null]> {
  const lok = await semuaLokasi(k.db);
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id);
  const g = cakupanGudang(k.u, "sj.lihat", lok);
  const s = cakupanSite(k.u, "sj.lihat", lok, sites);
  return [g === "SEMUA" ? null : g, s === "SEMUA" ? null : s];
}

export async function daftarSJ(k: Ktx, f: { status?: string; cari?: string; halaman?: number } = {}) {
  await wajibIzin(k, "sj.lihat");
  const [g, s] = await cakupanSJ(k);
  return (await k.db.query(
    `SELECT sj.*, count(*) OVER () AS total_baris, g.nama AS gudang_asal, s.nama AS site_tujuan, (SELECT count(*) FROM surat_jalan_baris WHERE surat_jalan_id = sj.id) AS jumlah_baris
     FROM surat_jalan sj JOIN gudang g ON g.id = sj.gudang_asal_id JOIN site s ON s.id = sj.site_tujuan_id
     WHERE ($1::uuid[] IS NULL OR sj.gudang_asal_id = ANY($1) OR sj.site_tujuan_id = ANY($2::uuid[])) AND ($3::text IS NULL OR sj.status = $3)
       AND ($4::text IS NULL OR sj.nomor ILIKE '%'||$4||'%' OR g.nama ILIKE '%'||$4||'%' OR s.nama ILIKE '%'||$4||'%')
     ORDER BY sj.dibuat_pada DESC ${batasHal(f.halaman, 300)}`, [g, s, f.status || null, f.cari?.trim() || null])).rows;
}

/** Jumlah surat jalan per status dalam cakupan yang sama seperti daftarSJ. */
export async function ringkasSJ(k: Ktx): Promise<Record<string, number>> {
  await wajibIzin(k, "sj.lihat");
  const [g, s] = await cakupanSJ(k);
  const r = await k.db.query(
    `SELECT status, count(*)::int AS n FROM surat_jalan sj
     WHERE ($1::uuid[] IS NULL OR sj.gudang_asal_id = ANY($1) OR sj.site_tujuan_id = ANY($2::uuid[])) GROUP BY status`, [g, s]);
  return Object.fromEntries(r.rows.map((x) => [x.status, Number(x.n)]));
}

export async function detailSJ(k: Ktx, id: string) {
  await wajibIzin(k, "sj.lihat");
  const r = await k.db.query(
    `SELECT sj.*, g.nama AS gudang_asal, g.site_id AS site_asal_id, s.nama AS site_tujuan, a.nama_tampil AS pembuat, b.nama_tampil AS pengirim, c.nama_tampil AS penerima_akun
     FROM surat_jalan sj JOIN gudang g ON g.id = sj.gudang_asal_id JOIN site s ON s.id = sj.site_tujuan_id
     JOIN pengguna_nama a ON a.id = sj.dibuat_oleh LEFT JOIN pengguna_nama b ON b.id = sj.dikirim_oleh LEFT JOIN pengguna_nama c ON c.id = sj.diterima_oleh
     WHERE sj.id = $1`, [id]);
  if (!r.rowCount) return null;
  const sj = r.rows[0];
  const lok = await lokasiGudang(k.db, sj.gudang_asal_id).catch(() => null);
  const bolehLihat = (lok && bolehDiGudang(k.u, "sj.lihat", lok)) || bolehDiSite(k.u, "sj.lihat", sj.site_tujuan_id, await petaGudangSite(k.db));
  if (!bolehLihat) return null;
  const baris = (await k.db.query(
    `SELECT sb.*, b.kode, b.nama, s.kode AS satuan FROM surat_jalan_baris sb JOIN barang b ON b.id = sb.barang_id JOIN satuan s ON s.id = b.satuan_id
     WHERE sb.surat_jalan_id = $1`, [id])).rows;
  return { ...sj, baris };
}
