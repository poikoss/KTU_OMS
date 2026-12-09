import { Salah } from "../galat";
import { cakupanGudang, cakupanSite, punya } from "../izin";
import type { KolomCsv } from "../csv";
import { catat, semuaLokasi, wajibIzin, type Ktx } from "./konteks";

/*
 * Laporan operasional. Satu definisi dipakai untuk tampilan dan ekspor CSV, jadi angkanya selalu sama.
 * Semua laporan dihitung dari tabel transaksi, disaring sesuai izin & cakupan site/gudang pengguna.
 * Jumlah barang tidak pernah dijumlahkan lintas barang (satuannya berbeda).
 */

export const JENIS_LAPORAN = {
  "mutasi-stok": { judul: "Mutasi stok per barang", ikon: "ri-arrow-up-down-line", izin: "stok.lihat", ket: "Saldo tercatat awal, masuk, keluar, koreksi, dan saldo akhir per barang × gudang dalam satu periode." },
  "posisi-stok": { judul: "Posisi stok saat ini", ikon: "ri-stack-line", izin: "stok.lihat", ket: "Sisa stok tercatat per barang × gudang beserta batas min/ROP/maks." },
  "surat-jalan": { judul: "Surat jalan", ikon: "ri-truck-line", izin: "sj.lihat", ket: "Pengiriman antar gudang/site dalam periode, status, dan baris yang diterima dengan selisih." },
  pembelian: { judul: "Purchase order", ikon: "ri-shopping-bag-3-line", izin: "po.lihat", ket: "PO dalam periode, status, dan baris yang belum diterima penuh." },
  selisih: { judul: "Selisih penerimaan & kiriman", ikon: "ri-alert-line", izin: null, ket: "Baris penerimaan, faktur, dan surat jalan yang bertanda selisih dalam periode." },
} as const;
export type JenisLaporan = keyof typeof JENIS_LAPORAN;
/** Jenis ekspor: semua laporan + riwayat mutasi (dari halaman Riwayat Stok). */
export type JenisEkspor = JenisLaporan | "mutasi";

export interface HasilLaporan {
  jenis: JenisEkspor; judul: string; keterangan: string[]; kolom: KolomCsv[];
  baris: Record<string, unknown>[]; terpotong: boolean; periode: { dari: string; sampai: string } | null;
}

export const BATAS_LAYAR = 1000;
export const BATAS_EKSPOR = 20000;
const TGL = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type SP = Record<string, string | undefined>;

const hariIni = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
function tanggalSah(v: string | undefined, label: string): string | null {
  if (!v) return null;
  if (!TGL.test(v) || Number.isNaN(Date.parse(v + "T00:00:00Z")) || new Date(v + "T00:00:00Z").toISOString().slice(0, 10) !== v) throw new Salah(`${label} tidak sah. Gunakan format tanggal yang benar.`);
  return v;
}
/** Periode default: awal bulan ini s.d. hari ini (WIB). Paling panjang 366 hari. */
export function periode(sp: SP) {
  const h = hariIni();
  const dari = tanggalSah(sp.dari, "Tanggal awal") ?? h.slice(0, 8) + "01";
  const sampai = tanggalSah(sp.sampai, "Tanggal akhir") ?? h;
  if (dari > sampai) throw new Salah("Tanggal awal tidak boleh lebih akhir dari tanggal akhir.");
  if ((Date.parse(sampai) - Date.parse(dari)) / 86_400_000 > 366) throw new Salah("Periode paling panjang 366 hari. Persempit rentang tanggal.");
  return { dari, sampai };
}
const idOps = (v: string | undefined, label: string) => {
  if (!v) return null;
  if (!UUID.test(v)) throw new Salah(`Pilihan ${label} tidak sah.`);
  return v;
};
const statusOps = (v: string | undefined, sah: string[]) => {
  if (!v) return null;
  if (!sah.includes(v)) throw new Salah("Pilihan status tidak sah.");
  return v;
};

async function cakupan(k: Ktx, izin: string) {
  const lok = await semuaLokasi(k.db);
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id as string);
  const g = cakupanGudang(k.u, izin, lok), s = cakupanSite(k.u, izin, lok, sites);
  return { gudang: g === "SEMUA" ? null : g, site: s === "SEMUA" ? null : s };
}

/** Laporan yang boleh dibuka pengguna ini (untuk menu & halaman ringkas). */
export function laporanTersedia(u: Ktx["u"]): JenisLaporan[] {
  if (!punya(u, "laporan.lihat")) return [];
  return (Object.keys(JENIS_LAPORAN) as JenisLaporan[]).filter((j) => {
    const izin = JENIS_LAPORAN[j].izin;
    return izin ? punya(u, izin) : ["penerimaan.lihat", "faktur.lihat", "sj.lihat"].some((x) => punya(u, x));
  });
}

/**
 * Menyusun laporan. mode "ekspor" mewajibkan izin `ekspor`, memakai batas baris lebih besar,
 * menolak bila hasilnya melebihi batas (tidak diam-diam terpotong), dan mencatat ekspor di jejak audit.
 */
export async function susunLaporan(k: Ktx, jenis: string, sp: SP, mode: "layar" | "ekspor"): Promise<HasilLaporan> {
  if (mode === "ekspor") await wajibIzin(k, "ekspor");
  if (jenis !== "mutasi") {
    await wajibIzin(k, "laporan.lihat");
    if (!(jenis in JENIS_LAPORAN)) throw new Salah("Jenis laporan tidak dikenal.");
  }
  const batas = mode === "ekspor" ? BATAS_EKSPOR : BATAS_LAYAR;
  let h: HasilLaporan;
  switch (jenis as JenisEkspor) {
    case "mutasi-stok": h = await mutasiStok(k, sp, batas); break;
    case "posisi-stok": h = await posisiStok(k, sp, batas); break;
    case "surat-jalan": h = await suratJalan(k, sp, batas); break;
    case "pembelian": h = await pembelian(k, sp, batas); break;
    case "selisih": h = await selisih(k, sp, batas); break;
    case "mutasi": h = await riwayatMutasi(k, sp, batas); break;
    default: throw new Salah("Jenis laporan tidak dikenal.");
  }
  if (mode === "ekspor") {
    if (h.terpotong) throw new Salah(`Data lebih dari ${BATAS_EKSPOR.toLocaleString("id-ID")} baris. Persempit periode atau saringan, lalu ekspor lagi.`);
    const saringan = Object.fromEntries(Object.entries(sp).filter(([kk, v]) => v && ["dari", "sampai", "gudang", "site", "status", "barang", "cari"].includes(kk)));
    await catat(k, `ekspor.${jenis}`, "laporan", jenis, { saringan, jumlahBaris: h.baris.length });
  }
  return h;
}

function potong(rows: Record<string, unknown>[], batas: number) {
  return { baris: rows.slice(0, batas), terpotong: rows.length > batas };
}

// ------------------------------------------------------------------ stok
async function mutasiStok(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  await wajibIzin(k, "stok.lihat");
  const p = periode(sp);
  const { gudang } = await cakupan(k, "stok.lihat");
  const r = await k.db.query(
    `SELECT g.nama AS gudang, b.kode, b.nama AS barang, s.kode AS satuan,
            sum(m.qty) FILTER (WHERE m.tanggal < $1) AS saldo_awal,
            coalesce(sum(m.qty) FILTER (WHERE m.jenis = 'MASUK' AND m.tanggal >= $1), 0) AS masuk,
            coalesce(-sum(m.qty) FILTER (WHERE m.jenis = 'KELUAR' AND m.tanggal >= $1), 0) AS keluar,
            coalesce(sum(m.qty) FILTER (WHERE m.jenis IN ('PENYESUAIAN','PEMBALIKAN') AND m.tanggal >= $1), 0) AS koreksi,
            sum(m.qty) AS saldo_akhir,
            count(*) FILTER (WHERE m.tanggal >= $1) AS transaksi
     FROM stok_mutasi m JOIN barang b ON b.id = m.barang_id JOIN satuan s ON s.id = b.satuan_id JOIN gudang g ON g.id = m.gudang_id
     WHERE m.tanggal <= $2 AND ($3::uuid[] IS NULL OR m.gudang_id = ANY($3)) AND ($4::uuid IS NULL OR m.gudang_id = $4)
     GROUP BY g.nama, b.kode, b.nama, s.kode
     HAVING count(*) FILTER (WHERE m.tanggal >= $1) > 0 OR coalesce(sum(m.qty) FILTER (WHERE m.tanggal < $1), 0) <> 0
     ORDER BY b.nama, g.nama LIMIT $5`, [p.dari, p.sampai, gudang, idOps(sp.gudang, "gudang"), batas + 1]);
  return {
    jenis: "mutasi-stok", judul: JENIS_LAPORAN["mutasi-stok"].judul, periode: p, ...potong(r.rows, batas),
    keterangan: ["Saldo dihitung dari catatan stok di sistem. Stok awal yang belum pernah dicatat tidak ikut dihitung dan tidak dianggap nol: saldo awal kosong berarti belum ada catatan sebelum periode.",
      "Koreksi = penyesuaian dan pembalikan yang sudah disetujui."],
    kolom: [{ kunci: "barang", judul: "Barang" }, { kunci: "kode", judul: "Kode" }, { kunci: "gudang", judul: "Gudang" }, { kunci: "satuan", judul: "Satuan" },
      { kunci: "saldo_awal", judul: "Saldo tercatat awal", jenis: "angka" }, { kunci: "masuk", judul: "Masuk", jenis: "angka" }, { kunci: "keluar", judul: "Keluar", jenis: "angka" },
      { kunci: "koreksi", judul: "Koreksi", jenis: "angka" }, { kunci: "saldo_akhir", judul: "Saldo tercatat akhir", jenis: "angka" }, { kunci: "transaksi", judul: "Jumlah transaksi", jenis: "angka" }],
  };
}

async function posisiStok(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  await wajibIzin(k, "stok.lihat");
  const { gudang } = await cakupan(k, "stok.lihat");
  const r = await k.db.query(
    `SELECT b.nama AS barang, b.kode, b.part_number, g.nama AS gudang, s.kode AS satuan, ss.saldo, ss.terakhir, b.batas_min, b.batas_rop, b.batas_max, b.aktif
     FROM stok_saldo ss JOIN barang b ON b.id = ss.barang_id JOIN gudang g ON g.id = ss.gudang_id JOIN satuan s ON s.id = b.satuan_id
     WHERE ($1::uuid[] IS NULL OR ss.gudang_id = ANY($1)) AND ($2::uuid IS NULL OR ss.gudang_id = $2) AND ($3::boolean IS FALSE OR ss.saldo <> 0)
     ORDER BY b.nama, g.nama LIMIT $4`, [gudang, idOps(sp.gudang, "gudang"), sp.status !== "SEMUA", batas + 1]);
  return {
    jenis: "posisi-stok", judul: JENIS_LAPORAN["posisi-stok"].judul, periode: null, ...potong(r.rows.map((x) => ({ ...x, aktif: x.aktif ? "Aktif" : "Nonaktif" })), batas),
    keterangan: ["Posisi per hari ini menurut catatan di sistem. Barang tanpa catatan stok tidak muncul (bukan berarti stoknya nol).",
      "Label status stok (menipis, waktunya pesan, dll.) belum ditampilkan sampai aturannya dikonfirmasi KTU (Q-INV-4)."],
    kolom: [{ kunci: "barang", judul: "Barang" }, { kunci: "kode", judul: "Kode" }, { kunci: "part_number", judul: "Part number" }, { kunci: "gudang", judul: "Gudang" },
      { kunci: "satuan", judul: "Satuan" }, { kunci: "saldo", judul: "Saldo tercatat", jenis: "angka" }, { kunci: "batas_min", judul: "Batas min", jenis: "angka" },
      { kunci: "batas_rop", judul: "ROP", jenis: "angka" }, { kunci: "batas_max", judul: "Batas maks", jenis: "angka" }, { kunci: "terakhir", judul: "Terakhir bergerak", jenis: "tanggal" },
      { kunci: "aktif", judul: "Status barang" }],
  };
}

async function riwayatMutasi(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  await wajibIzin(k, "stok.lihat");
  const dari = tanggalSah(sp.dari, "Tanggal awal"), sampai = tanggalSah(sp.sampai, "Tanggal akhir");
  if (dari && sampai && dari > sampai) throw new Salah("Tanggal awal tidak boleh lebih akhir dari tanggal akhir.");
  const { gudang } = await cakupan(k, "stok.lihat");
  const r = await k.db.query(
    `SELECT m.tanggal, m.nomor, m.jenis, m.sumber, g.nama AS gudang, b.kode AS barang_kode, b.nama AS barang, s.kode AS satuan, m.qty,
            m.pihak, m.no_dokumen, m.keterangan, p.nama_tampil AS dicatat_oleh, m.dibuat_pada,
            (SELECT nomor FROM stok_mutasi x WHERE x.id = m.membalik_id) AS membalik_nomor
     FROM stok_mutasi m JOIN barang b ON b.id = m.barang_id JOIN satuan s ON s.id = b.satuan_id JOIN gudang g ON g.id = m.gudang_id JOIN pengguna_nama p ON p.id = m.dibuat_oleh
     WHERE ($1::uuid[] IS NULL OR m.gudang_id = ANY($1)) AND ($2::uuid IS NULL OR m.gudang_id = $2) AND ($3::uuid IS NULL OR m.barang_id = $3)
       AND ($4::date IS NULL OR m.tanggal >= $4) AND ($5::date IS NULL OR m.tanggal <= $5)
     ORDER BY m.tanggal DESC, m.dibuat_pada DESC LIMIT $6`,
    [gudang, idOps(sp.gudang, "gudang"), idOps(sp.barang, "barang"), dari, sampai, batas + 1]);
  return {
    jenis: "mutasi", judul: "Riwayat stok", periode: dari && sampai ? { dari, sampai } : null, ...potong(r.rows, batas), keterangan: [],
    kolom: [{ kunci: "tanggal", judul: "Tanggal", jenis: "tanggal" }, { kunci: "nomor", judul: "Nomor" }, { kunci: "jenis", judul: "Jenis" }, { kunci: "sumber", judul: "Sumber" },
      { kunci: "gudang", judul: "Gudang" }, { kunci: "barang_kode", judul: "Kode barang" }, { kunci: "barang", judul: "Barang" }, { kunci: "satuan", judul: "Satuan" },
      { kunci: "qty", judul: "Jumlah (+masuk / -keluar)", jenis: "angka" }, { kunci: "pihak", judul: "Pihak" }, { kunci: "no_dokumen", judul: "No. dokumen" },
      { kunci: "keterangan", judul: "Keterangan" }, { kunci: "membalik_nomor", judul: "Membalik nomor" }, { kunci: "dicatat_oleh", judul: "Dicatat oleh" }, { kunci: "dibuat_pada", judul: "Waktu dicatat", jenis: "waktu" }],
  };
}

// ------------------------------------------------------------------ distribusi
async function suratJalan(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  await wajibIzin(k, "sj.lihat");
  const p = periode(sp);
  const c = await cakupan(k, "sj.lihat");
  const r = await k.db.query(
    `SELECT sj.nomor, sj.tanggal, ga.nama AS gudang_asal, s.nama AS site_tujuan, sj.status, coalesce(kr.nama, sj.driver_nama) AS driver, sj.kendaraan,
            sj.dikirim_pada, sj.diterima_pada,
            (SELECT count(*) FROM surat_jalan_baris b WHERE b.surat_jalan_id = sj.id) AS jumlah_baris,
            CASE WHEN sj.status = 'DITERIMA' THEN (SELECT count(*) FROM surat_jalan_baris b WHERE b.surat_jalan_id = sj.id AND b.qty_terima IS DISTINCT FROM b.qty_kirim) END AS baris_selisih
     FROM surat_jalan sj JOIN gudang ga ON ga.id = sj.gudang_asal_id JOIN site s ON s.id = sj.site_tujuan_id LEFT JOIN karyawan kr ON kr.id = sj.driver_karyawan_id
     WHERE sj.tanggal BETWEEN $1 AND $2 AND ($3::uuid[] IS NULL OR sj.gudang_asal_id = ANY($3) OR sj.site_tujuan_id = ANY($4::uuid[]))
       AND ($5::text IS NULL OR sj.status = $5) AND ($6::uuid IS NULL OR sj.site_tujuan_id = $6)
     ORDER BY sj.tanggal DESC, sj.nomor DESC LIMIT $7`,
    [p.dari, p.sampai, c.gudang, c.site, statusOps(sp.status, ["DRAF", "DIKIRIM", "DITERIMA", "DIBATALKAN"]), idOps(sp.site, "site"), batas + 1]);
  return {
    jenis: "surat-jalan", judul: JENIS_LAPORAN["surat-jalan"].judul, periode: p, ...potong(r.rows, batas),
    keterangan: ["Baris selisih hanya dihitung untuk surat jalan yang sudah diterima (jumlah terima ≠ jumlah kirim)."],
    kolom: [{ kunci: "nomor", judul: "Nomor" }, { kunci: "tanggal", judul: "Tanggal", jenis: "tanggal" }, { kunci: "gudang_asal", judul: "Gudang asal" },
      { kunci: "site_tujuan", judul: "Site tujuan" }, { kunci: "status", judul: "Status" }, { kunci: "driver", judul: "Driver" }, { kunci: "kendaraan", judul: "Kendaraan" },
      { kunci: "dikirim_pada", judul: "Dikirim", jenis: "waktu" }, { kunci: "diterima_pada", judul: "Diterima", jenis: "waktu" },
      { kunci: "jumlah_baris", judul: "Jumlah baris", jenis: "angka" }, { kunci: "baris_selisih", judul: "Baris selisih", jenis: "angka" }],
  };
}

// ------------------------------------------------------------------ pengadaan
async function pembelian(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  await wajibIzin(k, "po.lihat");
  const p = periode(sp);
  const { site } = await cakupan(k, "po.lihat");
  const harga = punya(k.u, "harga.lihat");
  const r = await k.db.query(
    `SELECT po.nomor, po.tanggal, v.nama AS vendor, s.nama AS site_tujuan, po.status, coalesce(po.revisi_berlaku, 0) AS revisi, rv.total_hitung AS total,
            (SELECT count(*) FROM po_baris pb WHERE pb.po_id = po.id) AS jumlah_baris,
            CASE WHEN po.status = 'TERBIT' THEN (SELECT count(*) FROM po_baris pb JOIN po_baris_revisi br ON br.po_baris_id = pb.id AND br.po_revisi_id = rv.id
               WHERE pb.po_id = po.id AND br.qty > coalesce((SELECT sum(x.qty_baik) FROM penerimaan_baris x WHERE x.po_baris_id = pb.id), 0)) END AS baris_belum_lengkap,
            (SELECT max(pn.tanggal) FROM penerimaan pn WHERE pn.po_id = po.id) AS penerimaan_terakhir
     FROM po JOIN vendor v ON v.id = po.vendor_id JOIN site s ON s.id = po.site_tujuan_id
     LEFT JOIN po_revisi rv ON rv.po_id = po.id AND rv.revisi_no = coalesce(po.revisi_berlaku, 0)
     WHERE po.tanggal BETWEEN $1 AND $2 AND ($3::uuid[] IS NULL OR po.site_tujuan_id = ANY($3)) AND ($4::text IS NULL OR po.status = $4) AND ($5::uuid IS NULL OR po.site_tujuan_id = $5)
     ORDER BY po.tanggal DESC, po.nomor DESC LIMIT $6`,
    [p.dari, p.sampai, site, statusOps(sp.status, ["DIAJUKAN", "TERBIT", "DITOLAK", "DIBATALKAN", "DITUTUP"]), idOps(sp.site, "site"), batas + 1]);
  const kolom: KolomCsv[] = [{ kunci: "nomor", judul: "Nomor PO" }, { kunci: "tanggal", judul: "Tanggal", jenis: "tanggal" }, { kunci: "vendor", judul: "Vendor" },
    { kunci: "site_tujuan", judul: "Site tujuan" }, { kunci: "status", judul: "Status" }, { kunci: "revisi", judul: "Revisi berlaku", jenis: "angka" },
    ...(harga ? [{ kunci: "total", judul: "Total (Rp)", jenis: "angka" as const }] : []),
    { kunci: "jumlah_baris", judul: "Jumlah baris", jenis: "angka" }, { kunci: "baris_belum_lengkap", judul: "Baris belum diterima penuh", jenis: "angka" },
    { kunci: "penerimaan_terakhir", judul: "Penerimaan terakhir", jenis: "tanggal" }];
  // Nilai harga dibuang di server bila tidak berizin, bukan hanya disembunyikan di tampilan.
  const rows = harga ? r.rows : r.rows.map((x) => { const salin = { ...x }; delete salin.total; return salin; });
  return {
    jenis: "pembelian", judul: JENIS_LAPORAN.pembelian.judul, periode: p, ...potong(rows, batas), kolom,
    keterangan: ["Baris belum diterima penuh = jumlah barang baik yang diterima masih di bawah jumlah dipesan pada revisi berlaku (hanya untuk PO terbit). Retur belum dikurangkan.",
      ...(harga ? [] : ["Kolom nilai/harga tidak ditampilkan karena Anda tidak memegang izin melihat harga."])],
  };
}

async function selisih(k: Ktx, sp: SP, batas: number): Promise<HasilLaporan> {
  const p = periode(sp);
  const bagian: string[] = [];
  const par: unknown[] = [p.dari, p.sampai];
  const ambil = (v: unknown) => { par.push(v); return `$${par.length}`; };
  if (punya(k.u, "penerimaan.lihat")) {
    const { site } = await cakupan(k, "penerimaan.lihat");
    bagian.push(`SELECT 'Penerimaan PO' AS sumber, pn.tanggal, pn.nomor AS dokumen, po.nomor AS dokumen_induk, pb.deskripsi AS barang, pb.satuan, x.tanda_selisih AS tanda,
        x.qty_sj_vendor AS qty_dokumen, x.qty_datang AS qty_aktual, x.catatan_kondisi AS catatan
      FROM penerimaan_baris x JOIN penerimaan pn ON pn.id = x.penerimaan_id JOIN po ON po.id = pn.po_id JOIN po_baris pb ON pb.id = x.po_baris_id
      WHERE x.tanda_selisih IS NOT NULL AND pn.tanggal BETWEEN $1 AND $2 AND (${ambil(site)}::uuid[] IS NULL OR po.site_tujuan_id = ANY(${"$" + par.length}::uuid[]))`);
  }
  if (punya(k.u, "faktur.lihat")) {
    const { site } = await cakupan(k, "faktur.lihat");
    bagian.push(`SELECT 'Faktur vendor' AS sumber, f.tanggal_faktur AS tanggal, f.nomor || ' (' || f.nomor_faktur_vendor || ')' AS dokumen, po.nomor AS dokumen_induk,
        pb.deskripsi AS barang, pb.satuan, x.tanda_selisih AS tanda, NULL::numeric AS qty_dokumen, x.qty AS qty_aktual, NULL::text AS catatan
      FROM faktur_baris x JOIN faktur f ON f.id = x.faktur_id JOIN po ON po.id = f.po_id JOIN po_baris pb ON pb.id = x.po_baris_id
      WHERE x.tanda_selisih IS NOT NULL AND f.tanggal_faktur BETWEEN $1 AND $2 AND (${ambil(site)}::uuid[] IS NULL OR po.site_tujuan_id = ANY(${"$" + par.length}::uuid[]))`);
  }
  if (punya(k.u, "sj.lihat")) {
    const c = await cakupan(k, "sj.lihat");
    const pg = ambil(c.gudang), ps = ambil(c.site);
    bagian.push(`SELECT 'Surat jalan' AS sumber, sj.tanggal, sj.nomor AS dokumen, s.nama AS dokumen_induk, b.nama AS barang, st.kode AS satuan,
        CASE WHEN x.qty_terima < x.qty_kirim THEN 'KURANG_DITERIMA' ELSE 'LEBIH_DITERIMA' END AS tanda, x.qty_kirim AS qty_dokumen, x.qty_terima AS qty_aktual, sj.catatan_terima AS catatan
      FROM surat_jalan_baris x JOIN surat_jalan sj ON sj.id = x.surat_jalan_id JOIN barang b ON b.id = x.barang_id JOIN satuan st ON st.id = b.satuan_id JOIN site s ON s.id = sj.site_tujuan_id
      WHERE sj.status = 'DITERIMA' AND x.qty_terima IS DISTINCT FROM x.qty_kirim AND sj.tanggal BETWEEN $1 AND $2
        AND (${pg}::uuid[] IS NULL OR sj.gudang_asal_id = ANY(${pg}::uuid[]) OR sj.site_tujuan_id = ANY(${ps}::uuid[]))`);
  }
  if (!bagian.length) await wajibIzin(k, "penerimaan.lihat");
  const r = await k.db.query(`${bagian.join(" UNION ALL ")} ORDER BY tanggal DESC, dokumen LIMIT ${batas + 1}`, par);
  return {
    jenis: "selisih", judul: JENIS_LAPORAN.selisih.judul, periode: p, ...potong(r.rows, batas),
    keterangan: ["Tanda selisih diberikan sistem saat dokumen dicatat (mis. kelebihan kirim, harga beda dengan PO, jumlah terima ≠ kirim).",
      "Hanya sumber yang boleh Anda lihat yang ditampilkan."],
    kolom: [{ kunci: "sumber", judul: "Sumber" }, { kunci: "tanggal", judul: "Tanggal", jenis: "tanggal" }, { kunci: "dokumen", judul: "Dokumen" },
      { kunci: "dokumen_induk", judul: "PO / site tujuan" }, { kunci: "barang", judul: "Barang" }, { kunci: "satuan", judul: "Satuan" }, { kunci: "tanda", judul: "Tanda" },
      { kunci: "qty_dokumen", judul: "Jumlah di dokumen", jenis: "angka" }, { kunci: "qty_aktual", judul: "Jumlah aktual/ditagih", jenis: "angka" }, { kunci: "catatan", judul: "Catatan" }],
  };
}
