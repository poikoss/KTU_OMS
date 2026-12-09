import { AksesDitolak, Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { bolehMemutus, cakupanSite, punya } from "../izin";
import { hitungBaris, hitungTotal, posisiBaris, totalBeda, type BentukDiskon } from "../hitung";
import { nilaiPengaturan } from "./pengaturan";
import { postMutasi } from "./stok";
import { jejakAjukan, putuskan, type Keputusan } from "./putusan";
import {
  catat, opsTeks, semuaLokasi, wajibIzin, wajibIzinGudang, wajibIzinSite, wajibNonNegatif, wajibPositif,
  wajibTanggal, wajibTeks, type Ktx,
} from "./konteks";
import { batasHal } from "../paginasi";

// ------------------------------------------------------------------ util
export interface BarisHargaInput { qty: number; harga: number; diskonBentuk: BentukDiskon; diskonNilai: number }

function barisHarga(b: BarisHargaInput) {
  const qty = wajibNonNegatif(b.qty, "Jumlah");
  const harga = wajibNonNegatif(b.harga, "Harga satuan");
  try {
    return { qty, harga, ...hitungBaris({ qty, harga, diskonBentuk: b.diskonBentuk || null, diskonNilai: Number(b.diskonNilai || 0) }) };
  } catch (e) { throw new Salah((e as Error).message); }
}

function total(subs: number[], d: number, p: number, bt: number) {
  try { return hitungTotal(subs, d, p, bt); } catch (e) { throw new Salah((e as Error).message); }
}

/** Kolom harga dihapus di server bila pengguna tidak punya izin harga.lihat (L3). */
const KOLOM_HARGA = /^(harga|harga_satuan|harga_po|diskon_.*|subtotal|total_.*|ppn_.*|biaya_.*|nilai)$/;
export function saringHarga<T>(k: Ktx, data: T): T {
  if (punya(k.u, "harga.lihat")) return data;
  const sapu = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sapu);
    if (v && typeof v === "object" && !(v instanceof Date)) {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([kk]) => !KOLOM_HARGA.test(kk)).map(([kk, x]) => [kk, sapu(x)]));
    }
    return v;
  };
  return sapu(data) as T;
}

export function hitungPerStatus(rows: { status: string; n: number }[]): Record<string, number> {
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
}

async function sitesBoleh(k: Ktx, izin: string): Promise<string[] | null> {
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id);
  const c = cakupanSite(k.u, izin, await semuaLokasi(k.db), sites);
  return c === "SEMUA" ? null : c;
}

// ------------------------------------------------------------------ PR
export interface BarisPermintaan { barangId?: string | null; deskripsi: string; partNumber?: string | null; satuan: string; qty: number; keterangan?: string | null }

export async function buatPR(k: Ktx, i: { siteId: string; tanggal: string; keperluan?: string | null; baris: BarisPermintaan[] }): Promise<string> {
  await wajibIzinSite(k, "pr.buat", i.siteId);
  const tanggal = wajibTanggal(i.tanggal);
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu barang yang diminta.");
  const nomor = await nomorBaru(k.db, "PR", tanggal);
  const r = await k.db.query("INSERT INTO pr (nomor, site_id, tanggal, keperluan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [nomor, i.siteId, tanggal, opsTeks(i.keperluan), k.u.id]);
  const id = r.rows[0].id;
  for (const b of i.baris) {
    await k.db.query("INSERT INTO pr_baris (pr_id, barang_id, deskripsi, part_number, satuan, qty, keterangan) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, b.barangId || null, wajibTeks(b.deskripsi, "Nama barang", 300), opsTeks(b.partNumber, 100), wajibTeks(b.satuan, "Satuan", 20), wajibPositif(b.qty, "Jumlah"), opsTeks(b.keterangan)]);
  }
  await jejakAjukan(k, "PR", id);
  await catat(k, "pr.buat", "pr", id, { nomor, ...i });
  return id;
}

export async function putusPR(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null) {
  const r = await k.db.query("SELECT * FROM pr WHERE id = $1 FOR UPDATE", [id]);
  if (!r.rowCount) throw new Salah("Permintaan barang tidak ditemukan.");
  await putuskan(k, { jenis: "PR", tabel: "pr", id, keputusan, catatan, siteId: r.rows[0].site_id, pelaku: [r.rows[0].dibuat_oleh] });
}

export async function daftarPR(k: Ktx, f: { status?: string; cari?: string; halaman?: number } = {}) {
  await wajibIzin(k, "pr.lihat");
  const sites = await sitesBoleh(k, "pr.lihat");
  return (await k.db.query(
    `SELECT pr.*, count(*) OVER () AS total_baris, s.nama AS site, p.nama_tampil AS pembuat, (SELECT count(*) FROM pr_baris WHERE pr_id = pr.id) AS jumlah_baris
     FROM pr JOIN site s ON s.id = pr.site_id JOIN pengguna_nama p ON p.id = pr.dibuat_oleh
     WHERE ($1::uuid[] IS NULL OR pr.site_id = ANY($1)) AND ($2::text IS NULL OR pr.status = $2)
       AND ($3::text IS NULL OR pr.nomor ILIKE '%'||$3||'%' OR pr.keperluan ILIKE '%'||$3||'%' OR s.nama ILIKE '%'||$3||'%')
     ORDER BY pr.dibuat_pada DESC ${batasHal(f.halaman, 300)}`, [sites, f.status || null, f.cari?.trim() || null])).rows;
}

/** Jumlah per status, dengan cakupan site yang sama seperti daftarPR (tanpa saringan status/cari). */
export async function ringkasPR(k: Ktx): Promise<Record<string, number>> {
  await wajibIzin(k, "pr.lihat");
  const sites = await sitesBoleh(k, "pr.lihat");
  return hitungPerStatus((await k.db.query(
    "SELECT status, count(*)::int AS n FROM pr WHERE ($1::uuid[] IS NULL OR site_id = ANY($1)) GROUP BY status", [sites])).rows);
}

export async function detailPR(k: Ktx, id: string) {
  await wajibIzin(k, "pr.lihat");
  const sites = await sitesBoleh(k, "pr.lihat");
  const r = await k.db.query(
    `SELECT pr.*, s.nama AS site, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus FROM pr JOIN site s ON s.id = pr.site_id
     JOIN pengguna_nama p ON p.id = pr.dibuat_oleh LEFT JOIN pengguna_nama q ON q.id = pr.diputus_oleh
     WHERE pr.id = $1 AND ($2::uuid[] IS NULL OR pr.site_id = ANY($2))`, [id, sites]);
  if (!r.rowCount) return null;
  const baris = await k.db.query("SELECT * FROM pr_baris WHERE pr_id = $1", [id]);
  const po = await k.db.query("SELECT id, nomor, status FROM po WHERE pr_id = $1", [id]);
  return { ...r.rows[0], baris: baris.rows, po: po.rows };
}

// ------------------------------------------------------------------ penawaran (lapis 1)
export interface BarisDokumenHarga extends BarisHargaInput { barangId?: string | null; deskripsi: string; partNumber?: string | null; satuan: string }

export async function buatPenawaran(k: Ktx, i: { vendorId: string; nomorVendor?: string | null; tanggal: string; berlakuSampai?: string | null; prId?: string | null; catatan?: string | null; totalTertulis?: number | null; baris: BarisDokumenHarga[] }) {
  await wajibIzin(k, "po.buat");
  const tanggal = wajibTanggal(i.tanggal);
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu barang.");
  const nomor = await nomorBaru(k.db, "PNW", tanggal);
  const r = await k.db.query(
    `INSERT INTO penawaran (nomor, vendor_id, nomor_vendor, tanggal, berlaku_sampai, pr_id, catatan, total_tertulis, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [nomor, i.vendorId, opsTeks(i.nomorVendor, 100), tanggal, i.berlakuSampai || null, i.prId || null, opsTeks(i.catatan), i.totalTertulis ?? null, k.u.id]);
  const id = r.rows[0].id;
  for (const b of i.baris) {
    const h = barisHarga(b);
    if (h.qty <= 0) throw new Salah("Jumlah harus lebih dari 0.");
    await k.db.query(
      `INSERT INTO penawaran_baris (penawaran_id, barang_id, deskripsi, part_number, satuan, qty, harga_satuan, diskon_bentuk, diskon_nilai, diskon_rupiah, subtotal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, b.barangId || null, wajibTeks(b.deskripsi, "Nama barang", 300), opsTeks(b.partNumber, 100), wajibTeks(b.satuan, "Satuan", 20), h.qty, h.harga, b.diskonBentuk || null, Number(b.diskonNilai || 0), h.diskonRupiah, h.subtotal]);
  }
  await catat(k, "penawaran.catat", "penawaran", id, { nomor, ...i });
  return id;
}

export async function daftarPenawaran(k: Ktx, f: { cari?: string; halaman?: number } = {}) {
  await wajibIzin(k, "po.lihat");
  const harga = punya(k.u, "harga.lihat");
  const rows = (await k.db.query(
    `SELECT pn.*, count(*) OVER () AS total_baris, v.nama AS vendor, (SELECT sum(subtotal) FROM penawaran_baris WHERE penawaran_id = pn.id) AS jumlah_baris_nilai
     FROM penawaran pn JOIN vendor v ON v.id = pn.vendor_id
     WHERE ($1::text IS NULL OR pn.nomor ILIKE '%'||$1||'%' OR ($2 AND (pn.nomor_vendor ILIKE '%'||$1||'%' OR v.nama ILIKE '%'||$1||'%')))
     ORDER BY pn.dibuat_pada DESC ${batasHal(f.halaman, 300)}`, [f.cari?.trim() || null, harga])).rows;
  // Sama dengan daftarPO (B4): identitas vendor & nomor dokumen vendor hanya untuk pemegang harga.lihat (B10).
  if (!harga) for (const r of rows) { delete r.vendor; delete r.nomor_vendor; }
  return saringHarga(k, rows);
}

// ------------------------------------------------------------------ PO (lapis 2)
export interface InputPO {
  vendorId: string; siteTujuanId: string; gudangTujuanId?: string | null; prId?: string | null; penawaranId?: string | null;
  tanggal: string; diskonDokumen?: number; ppnNilai?: number; ppnKeterangan?: string | null; biayaTambahan?: number;
  biayaKeterangan?: string | null; totalTertulis?: number | null;
  baris: (BarisDokumenHarga & { bukanBarangStok?: boolean })[];
}

async function simpanRevisi(k: Ktx, poId: string, revisiNo: number, alasan: string | null, i: { diskonDokumen?: number; ppnNilai?: number; ppnKeterangan?: string | null; biayaTambahan?: number; biayaKeterangan?: string | null; totalTertulis?: number | null }, baris: { poBarisId: string; h: ReturnType<typeof barisHarga>; bentuk: BentukDiskon; nilai: number }[]) {
  const d = wajibNonNegatif(i.diskonDokumen, "Diskon dokumen");
  const p = wajibNonNegatif(i.ppnNilai, "PPN");
  const bt = wajibNonNegatif(i.biayaTambahan, "Biaya tambahan");
  const t = total(baris.map((b) => b.h.subtotal), d, p, bt);
  const r = await k.db.query(
    `INSERT INTO po_revisi (po_id, revisi_no, alasan, diskon_dokumen, ppn_nilai, ppn_keterangan, biaya_tambahan, biaya_keterangan, total_hitung, total_tertulis, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [poId, revisiNo, alasan, d, p, opsTeks(i.ppnKeterangan, 200), bt, opsTeks(i.biayaKeterangan, 200), t, i.totalTertulis ?? null, k.u.id]);
  const revId = r.rows[0].id;
  for (const b of baris) {
    await k.db.query(
      `INSERT INTO po_baris_revisi (po_revisi_id, po_baris_id, qty, harga_satuan, diskon_bentuk, diskon_nilai, diskon_rupiah, subtotal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [revId, b.poBarisId, b.h.qty, b.h.harga, b.bentuk, b.nilai, b.h.diskonRupiah, b.h.subtotal]);
  }
  return { revId, total: t };
}

export async function buatPO(k: Ktx, i: InputPO): Promise<string> {
  await wajibIzinSite(k, "po.buat", i.siteTujuanId);
  const tanggal = wajibTanggal(i.tanggal);
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu baris barang.");
  if (i.gudangTujuanId) {
    const g = await k.db.query("SELECT site_id FROM gudang WHERE id = $1", [i.gudangTujuanId]);
    if (g.rows[0]?.site_id !== i.siteTujuanId) throw new Salah("Gudang tujuan tidak berada di site tujuan.");
  }
  if (i.prId) {
    const pr = await k.db.query("SELECT status FROM pr WHERE id = $1", [i.prId]);
    if (pr.rows[0]?.status !== "DISETUJUI") throw new Salah("PO hanya bisa merujuk permintaan barang yang sudah disetujui.");
  }
  const nomor = await nomorBaru(k.db, "PO", tanggal);
  const r = await k.db.query(
    `INSERT INTO po (nomor, vendor_id, site_tujuan_id, gudang_tujuan_id, pr_id, penawaran_id, tanggal, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [nomor, i.vendorId, i.siteTujuanId, i.gudangTujuanId || null, i.prId || null, i.penawaranId || null, tanggal, k.u.id]);
  const poId = r.rows[0].id;
  const baris = [];
  let urut = 0;
  for (const b of i.baris) {
    const h = barisHarga(b);
    if (h.qty <= 0) throw new Salah("Jumlah setiap baris harus lebih dari 0.");
    let desk = b.deskripsi, pn = b.partNumber ?? null, sat = b.satuan;
    if (b.barangId) {
      const m = await k.db.query("SELECT b.nama, b.part_number, s.kode FROM barang b JOIN satuan s ON s.id = b.satuan_id WHERE b.id = $1", [b.barangId]);
      if (!m.rowCount) throw new Salah("Barang tidak ditemukan.");
      desk = desk?.trim() || m.rows[0].nama; pn = pn || m.rows[0].part_number; sat = sat || m.rows[0].kode;
    }
    const pb = await k.db.query(
      `INSERT INTO po_baris (po_id, urutan, barang_id, deskripsi, part_number, satuan, bukan_barang_stok) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [poId, ++urut, b.barangId || null, wajibTeks(desk, "Nama barang", 300), opsTeks(pn, 100), wajibTeks(sat, "Satuan", 20), !b.barangId || !!b.bukanBarangStok]);
    baris.push({ poBarisId: pb.rows[0].id, h, bentuk: b.diskonBentuk || null, nilai: Number(b.diskonNilai || 0) });
  }
  const { revId, total: t } = await simpanRevisi(k, poId, 0, null, i, baris);
  await jejakAjukan(k, "PO", revId);
  await catat(k, "po.buat", "po", poId, { nomor, total: t, totalBeda: totalBeda(t, i.totalTertulis ?? null), ...i });
  return poId;
}

export async function ajukanRevisiPO(k: Ktx, poId: string, i: { alasan: string; diskonDokumen?: number; ppnNilai?: number; ppnKeterangan?: string | null; biayaTambahan?: number; biayaKeterangan?: string | null; totalTertulis?: number | null; baris: (BarisHargaInput & { poBarisId: string })[] }): Promise<string> {
  const po = (await k.db.query("SELECT * FROM po WHERE id = $1 FOR UPDATE", [poId])).rows[0];
  if (!po) throw new Salah("PO tidak ditemukan.");
  await wajibIzinSite(k, "po.buat", po.site_tujuan_id);
  if (po.status !== "TERBIT") throw new Salah("Revisi hanya bisa dibuat untuk PO yang sudah terbit dan belum ditutup.");
  const pending = await k.db.query("SELECT 1 FROM po_revisi WHERE po_id = $1 AND status = 'DIAJUKAN'", [poId]);
  if (pending.rowCount) throw new Salah("Masih ada revisi yang menunggu persetujuan. Tunggu keputusan revisi itu dulu.");
  const alasan = wajibTeks(i.alasan, "Alasan revisi");
  const lines = (await k.db.query("SELECT id FROM po_baris WHERE po_id = $1", [poId])).rows.map((r) => r.id);
  if (i.baris.length !== lines.length || !i.baris.every((b) => lines.includes(b.poBarisId))) {
    throw new Salah("Revisi harus memuat semua baris PO (isi jumlah 0 untuk baris yang dibatalkan).");
  }
  const pos = await posisiPO(k, poId);
  const baris = i.baris.map((b) => {
    const h = barisHarga(b);
    const p = pos.get(b.poBarisId)!;
    if (h.qty < p.baik - p.dikembalikan) {
      throw new Salah(`Jumlah baru (${h.qty}) lebih kecil dari barang yang sudah diterima dan masih dipegang (${p.baik - p.dikembalikan}). Selesaikan lewat retur dulu.`);
    }
    return { poBarisId: b.poBarisId, h, bentuk: b.diskonBentuk || null, nilai: Number(b.diskonNilai || 0) };
  });
  const no = (await k.db.query("SELECT max(revisi_no) + 1 AS n FROM po_revisi WHERE po_id = $1", [poId])).rows[0].n;
  const { revId } = await simpanRevisi(k, poId, no, alasan, i, baris);
  await jejakAjukan(k, "PO", revId);
  await catat(k, "po.revisi.ajukan", "po", poId, { revisi: no, ...i }, undefined, alasan);
  return revId;
}

/** Memutus revisi PO (termasuk revisi 0 = penerbitan PO). */
export async function putusRevisiPO(k: Ktx, revisiId: string, keputusan: Keputusan, catatan: string | null) {
  const rev = (await k.db.query("SELECT * FROM po_revisi WHERE id = $1 FOR UPDATE", [revisiId])).rows[0];
  if (!rev) throw new Salah("Revisi PO tidak ditemukan.");
  const po = (await k.db.query("SELECT * FROM po WHERE id = $1 FOR UPDATE", [rev.po_id])).rows[0];
  await putuskan(k, { jenis: "PO", tabel: "po_revisi", id: revisiId, keputusan, catatan, siteId: po.site_tujuan_id, pelaku: [rev.dibuat_oleh, po.dibuat_oleh] });
  if (rev.revisi_no === 0) {
    await k.db.query("UPDATE po SET status = $2, revisi_berlaku = $3 WHERE id = $1",
      [po.id, keputusan === "SETUJUI" ? "TERBIT" : "DITOLAK", keputusan === "SETUJUI" ? 0 : null]);
  } else if (keputusan === "SETUJUI") {
    await k.db.query("UPDATE po SET revisi_berlaku = $2 WHERE id = $1", [po.id, rev.revisi_no]);
  }
}

/** Tutup sisa PO / batalkan PO: perlu kewenangan persetujuan PO, bukan pembuat PO. */
export async function tutupPO(k: Ktx, poId: string, mode: "TUTUP" | "BATALKAN", alasanInput: string) {
  const po = (await k.db.query("SELECT * FROM po WHERE id = $1 FOR UPDATE", [poId])).rows[0];
  if (!po) throw new Salah("PO tidak ditemukan.");
  const alasan = wajibTeks(alasanInput, "Alasan");
  const ada = (await k.db.query("SELECT count(*)::int AS n FROM penerimaan WHERE po_id = $1", [poId])).rows[0].n;
  if (mode === "BATALKAN") {
    if (ada > 0) throw new Salah("PO yang sudah ada penerimaan barangnya tidak bisa dibatalkan. Gunakan \"Tutup sisa PO\".");
    if (po.status === "DIAJUKAN" && po.dibuat_oleh === k.u.id) {
      // Pembuat boleh menarik kembali PO yang belum diputus.
    } else {
      const cek = bolehMemutus(k.u, "PO", po.site_tujuan_id, [po.dibuat_oleh]);
      if (!cek.ok) throw new AksesDitolak(cek.alasan, "po.batalkan");
    }
    if (!["DIAJUKAN", "TERBIT"].includes(po.status)) throw new Salah("PO ini tidak bisa dibatalkan pada status sekarang.");
    await k.db.query("UPDATE po_revisi SET status = 'DITOLAK', diputus_oleh = $2, diputus_pada = now(), catatan_putusan = 'PO dibatalkan' WHERE po_id = $1 AND status = 'DIAJUKAN'", [poId, k.u.id]);
  } else {
    const cek = bolehMemutus(k.u, "PO", po.site_tujuan_id, [po.dibuat_oleh]);
    if (!cek.ok) throw new AksesDitolak(cek.alasan, "po.tutup");
    if (po.status !== "TERBIT") throw new Salah("Hanya PO yang sudah terbit yang bisa ditutup.");
  }
  const status = mode === "TUTUP" ? "DITUTUP" : "DIBATALKAN";
  await k.db.query("UPDATE po SET status = $2, alasan_tutup = $3, ditutup_oleh = $4, ditutup_pada = now() WHERE id = $1", [poId, status, alasan, k.u.id]);
  await k.db.query("INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh, alasan) VALUES ('PO',$1,$2,$3,$4)", [poId, mode, k.u.id, alasan]);
  await catat(k, `po.${mode.toLowerCase()}`, "po", poId, { status }, { status: po.status }, alasan);
}

/** Posisi kuantitas per baris PO (dihitung dari dokumen, arsitektur §6.3.6). */
export async function posisiPO(k: Ktx, poId: string) {
  const po = (await k.db.query("SELECT revisi_berlaku FROM po WHERE id = $1", [poId])).rows[0];
  const lines = (await k.db.query(
    `SELECT pb.id, coalesce(pbr.qty, 0) AS dipesan FROM po_baris pb
     LEFT JOIN po_revisi r ON r.po_id = pb.po_id AND r.revisi_no = $2
     LEFT JOIN po_baris_revisi pbr ON pbr.po_revisi_id = r.id AND pbr.po_baris_id = pb.id
     WHERE pb.po_id = $1`, [poId, po?.revisi_berlaku ?? 0])).rows;
  // Penerimaan dibaca tanpa saring RLS cakupan gudang: posisi PO harus lengkap
  // agar validasi benar. Fungsi ini tidak mengembalikan isi dokumen, hanya jumlah.
  const pen = (await k.db.query(
    `SELECT pnb.po_baris_id, pnb.qty_sj_vendor, pnb.qty_datang, pnb.qty_baik, pnb.qty_ditolak FROM penerimaan_baris pnb
     JOIN po_baris pb ON pb.id = pnb.po_baris_id WHERE pb.po_id = $1`, [poId])).rows;
  const ret = (await k.db.query(
    `SELECT rb.po_baris_id, sum(rb.qty) AS q FROM retur_baris rb JOIN retur r ON r.id = rb.retur_id
     WHERE r.po_id = $1 AND r.status = 'DISETUJUI' GROUP BY rb.po_baris_id`, [poId])).rows;
  const fak = (await k.db.query(
    `SELECT fb.po_baris_id, fb.qty FROM faktur_baris fb JOIN faktur f ON f.id = fb.faktur_id WHERE f.po_id = $1 AND f.status = 'DISETUJUI'`, [poId])).rows;
  const nota = (await k.db.query(
    `SELECT fb.po_baris_id, n.jenis, nb.qty FROM nota_baris nb JOIN nota n ON n.id = nb.nota_id JOIN faktur_baris fb ON fb.id = nb.faktur_baris_id
     JOIN faktur f ON f.id = fb.faktur_id WHERE f.po_id = $1 AND n.status = 'DISETUJUI'`, [poId])).rows;
  const out = new Map<string, ReturnType<typeof posisiBaris>>();
  for (const l of lines) {
    out.set(l.id, posisiBaris({
      dipesan: Number(l.dipesan),
      penerimaan: pen.filter((p) => p.po_baris_id === l.id).map((p) => ({ sjVendor: p.qty_sj_vendor === null ? null : Number(p.qty_sj_vendor), datang: Number(p.qty_datang), baik: Number(p.qty_baik), ditolak: Number(p.qty_ditolak) })),
      dikembalikan: Number(ret.find((r) => r.po_baris_id === l.id)?.q ?? 0),
      faktur: fak.filter((f) => f.po_baris_id === l.id).map((f) => Number(f.qty)),
      nota: nota.filter((n) => n.po_baris_id === l.id).map((n) => ({ jenis: n.jenis, qty: Number(n.qty) })),
    }));
  }
  return out;
}

export async function daftarPO(k: Ktx, f: { status?: string; cari?: string; halaman?: number } = {}) {
  await wajibIzin(k, "po.lihat");
  const sites = await sitesBoleh(k, "po.lihat");
  const rows = (await k.db.query(
    `SELECT po.*, count(*) OVER () AS total_baris, v.nama AS vendor, s.nama AS site, p.nama_tampil AS pembuat,
            (SELECT total_hitung FROM po_revisi r WHERE r.po_id = po.id AND r.revisi_no = coalesce(po.revisi_berlaku, 0)) AS total_hitung,
            (SELECT count(*) FROM penerimaan WHERE po_id = po.id) AS jumlah_penerimaan,
            (SELECT bool_or(status = 'DIAJUKAN') FROM po_revisi r WHERE r.po_id = po.id) AS ada_ajuan
     FROM po JOIN vendor v ON v.id = po.vendor_id JOIN site s ON s.id = po.site_tujuan_id JOIN pengguna_nama p ON p.id = po.dibuat_oleh
     WHERE ($1::uuid[] IS NULL OR po.site_tujuan_id = ANY($1)) AND ($2::text IS NULL OR po.status = $2)
       AND ($3::text IS NULL OR po.nomor ILIKE '%'||$3||'%' OR ($4 AND v.nama ILIKE '%'||$3||'%'))
     ORDER BY po.dibuat_pada DESC ${batasHal(f.halaman, 300)}`, [sites, f.status || null, f.cari?.trim() || null, punya(k.u, "harga.lihat")])).rows;
  // Vendor mengikuti aturan halaman detail PO: hanya untuk pemegang harga.lihat (B4, regresi R1).
  if (!punya(k.u, "harga.lihat")) for (const r of rows) delete r.vendor;
  return saringHarga(k, rows);
}

/** Jumlah PO per status dalam cakupan site yang sama seperti daftarPO. */
export async function ringkasPO(k: Ktx): Promise<Record<string, number>> {
  await wajibIzin(k, "po.lihat");
  const sites = await sitesBoleh(k, "po.lihat");
  return hitungPerStatus((await k.db.query(
    "SELECT status, count(*)::int AS n FROM po WHERE ($1::uuid[] IS NULL OR site_tujuan_id = ANY($1)) GROUP BY status", [sites])).rows);
}

export async function detailPO(k: Ktx, id: string) {
  await wajibIzin(k, "po.lihat");
  const sites = await sitesBoleh(k, "po.lihat");
  const po = (await k.db.query(
    `SELECT po.*, v.nama AS vendor, v.kode AS vendor_kode, s.nama AS site, g.nama AS gudang, p.nama_tampil AS pembuat,
            pr.nomor AS pr_nomor, pn.nomor AS penawaran_nomor, t.nama_tampil AS penutup
     FROM po JOIN vendor v ON v.id = po.vendor_id JOIN site s ON s.id = po.site_tujuan_id
     LEFT JOIN gudang g ON g.id = po.gudang_tujuan_id JOIN pengguna_nama p ON p.id = po.dibuat_oleh
     LEFT JOIN pr ON pr.id = po.pr_id LEFT JOIN penawaran pn ON pn.id = po.penawaran_id LEFT JOIN pengguna_nama t ON t.id = po.ditutup_oleh
     WHERE po.id = $1 AND ($2::uuid[] IS NULL OR po.site_tujuan_id = ANY($2))`, [id, sites])).rows[0];
  if (!po) return null;
  const revisi = (await k.db.query(
    `SELECT r.*, a.nama_tampil AS pembuat, b.nama_tampil AS pemutus FROM po_revisi r JOIN pengguna_nama a ON a.id = r.dibuat_oleh
     LEFT JOIN pengguna_nama b ON b.id = r.diputus_oleh WHERE r.po_id = $1 ORDER BY r.revisi_no`, [id])).rows;
  const barisRev = (await k.db.query(
    `SELECT pbr.*, r.revisi_no FROM po_baris_revisi pbr JOIN po_revisi r ON r.id = pbr.po_revisi_id WHERE r.po_id = $1`, [id])).rows;
  const baris = (await k.db.query("SELECT * FROM po_baris WHERE po_id = $1 ORDER BY urutan", [id])).rows;
  const pos = await posisiPO(k, id);
  const penerimaan = (await k.db.query(
    `SELECT pn.*, g.nama AS gudang, p.nama_tampil AS penerima FROM penerimaan pn JOIN gudang g ON g.id = pn.gudang_id
     JOIN pengguna_nama p ON p.id = pn.dibuat_oleh WHERE pn.po_id = $1 ORDER BY pn.dibuat_pada`, [id])).rows;
  const penBaris = (await k.db.query(
    `SELECT pnb.* FROM penerimaan_baris pnb JOIN penerimaan pn ON pn.id = pnb.penerimaan_id WHERE pn.po_id = $1`, [id])).rows;
  const retur = (await k.db.query(
    `SELECT r.*, pn.nomor AS penerimaan_nomor, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus FROM retur r
     JOIN penerimaan pn ON pn.id = r.penerimaan_id JOIN pengguna_nama p ON p.id = r.dibuat_oleh LEFT JOIN pengguna_nama q ON q.id = r.diputus_oleh
     WHERE r.po_id = $1 ORDER BY r.dibuat_pada`, [id])).rows;
  const returBaris = (await k.db.query(`SELECT rb.* FROM retur_baris rb JOIN retur r ON r.id = rb.retur_id WHERE r.po_id = $1`, [id])).rows;
  const faktur = (await k.db.query(
    `SELECT f.*, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus FROM faktur f JOIN pengguna_nama p ON p.id = f.dibuat_oleh
     LEFT JOIN pengguna_nama q ON q.id = f.diputus_oleh WHERE f.po_id = $1 ORDER BY f.dibuat_pada`, [id])).rows;
  const fakturBaris = (await k.db.query(`SELECT fb.* FROM faktur_baris fb JOIN faktur f ON f.id = fb.faktur_id WHERE f.po_id = $1`, [id])).rows;
  const nota = (await k.db.query(
    `SELECT n.*, f.nomor AS faktur_nomor, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus,
            (SELECT sum(nilai) FROM nota_baris WHERE nota_id = n.id) AS nilai
     FROM nota n JOIN faktur f ON f.id = n.faktur_id JOIN pengguna_nama p ON p.id = n.dibuat_oleh LEFT JOIN pengguna_nama q ON q.id = n.diputus_oleh
     WHERE f.po_id = $1 ORDER BY n.dibuat_pada`, [id])).rows;
  const data = {
    ...po, revisi, baris: baris.map((b) => ({ ...b, posisi: pos.get(b.id), versi: barisRev.filter((x) => x.po_baris_id === b.id) })),
    penerimaan: penerimaan.map((p) => ({ ...p, baris: penBaris.filter((x) => x.penerimaan_id === p.id) })),
    retur: retur.map((r) => ({ ...r, baris: returBaris.filter((x) => x.retur_id === r.id) })),
    faktur: faktur.map((f) => ({ ...f, baris: fakturBaris.filter((x) => x.faktur_id === f.id) })),
    nota,
  };
  return saringHarga(k, data);
}

// ------------------------------------------------------------------ penerimaan (lapis 3)
export interface BarisTerima { poBarisId: string; qtySjVendor?: number | null; qtyBaik: number; qtyDitolak: number; alasanTolak?: string | null; catatanKondisi?: string | null }

export async function catatPenerimaan(k: Ktx, poId: string, i: { gudangId: string; tanggal: string; noSjVendor?: string | null; catatan?: string | null; baris: BarisTerima[] }): Promise<string> {
  await wajibIzinGudang(k, "penerimaan.buat", i.gudangId);
  const po = (await k.db.query("SELECT * FROM po WHERE id = $1 FOR UPDATE", [poId])).rows[0];
  if (!po) throw new Salah("PO tidak ditemukan.");
  if (po.status !== "TERBIT") throw new Salah("Barang hanya bisa diterima untuk PO yang sudah terbit (disetujui) dan belum ditutup.");
  const g = (await k.db.query("SELECT site_id FROM gudang WHERE id = $1", [i.gudangId])).rows[0];
  if (g.site_id !== po.site_tujuan_id) throw new Salah("Gudang penerima tidak berada di site tujuan PO.");
  // Larangan rangkap (arsitektur §8.1.2, kategori DEFAULT; pengecualian belum tersedia).
  const penyetuju = (await k.db.query("SELECT diputus_oleh FROM po_revisi WHERE po_id = $1 AND status = 'DISETUJUI'", [poId])).rows.map((r) => r.diputus_oleh);
  if (po.dibuat_oleh === k.u.id) throw new AksesDitolak("Pembuat PO tidak bisa mencatat penerimaan barang untuk PO yang sama. Minta petugas gudang lain.", "penerimaan.rangkap");
  if (penyetuju.includes(k.u.id)) throw new AksesDitolak("Penyetuju PO tidak bisa mencatat penerimaan barang untuk PO yang sama.", "penerimaan.rangkap");
  const tanggal = wajibTanggal(i.tanggal);
  const baris = i.baris.filter((b) => Number(b.qtyBaik) > 0 || Number(b.qtyDitolak) > 0);
  if (!baris.length) throw new Salah("Isi jumlah barang yang datang pada minimal satu baris.");
  const pos = await posisiPO(k, poId);
  const masukStok = (await nilaiPengaturan<{ aktif: boolean }>(k.db, "penerimaan_po_masuk_stok")).aktif;
  const nomor = await nomorBaru(k.db, "TRM", tanggal);
  const r = await k.db.query(
    `INSERT INTO penerimaan (nomor, po_id, gudang_id, tanggal, no_sj_vendor, catatan, masuk_stok, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [nomor, poId, i.gudangId, tanggal, opsTeks(i.noSjVendor, 100), opsTeks(i.catatan), masukStok, k.u.id]);
  const id = r.rows[0].id;
  const tanda: string[] = [];
  let n = 0;
  for (const b of baris) {
    const pb = (await k.db.query("SELECT * FROM po_baris WHERE id = $1 AND po_id = $2", [b.poBarisId, poId])).rows[0];
    if (!pb) throw new Salah("Baris PO tidak cocok dengan PO ini.");
    const baik = wajibNonNegatif(b.qtyBaik, "Jumlah diterima baik");
    const tolak = wajibNonNegatif(b.qtyDitolak, "Jumlah ditolak");
    if (tolak > 0 && !b.alasanTolak?.trim()) throw new Salah(`Tulis alasan barang ditolak untuk "${pb.deskripsi}".`);
    const datang = baik + tolak;
    const p = pos.get(pb.id)!;
    const flags: string[] = [];
    if (p.datang + datang > p.dipesan) flags.push("KELEBIHAN_KIRIM");
    if (b.qtySjVendor !== null && b.qtySjVendor !== undefined && Number(b.qtySjVendor) > datang) flags.push("KURANG_DARI_SJ");
    tanda.push(...flags);
    await k.db.query(
      `INSERT INTO penerimaan_baris (penerimaan_id, po_baris_id, po_revisi_no, qty_sj_vendor, qty_datang, qty_baik, qty_ditolak, alasan_tolak, catatan_kondisi, tanda_selisih)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, pb.id, po.revisi_berlaku, b.qtySjVendor ?? null, datang, baik, tolak, opsTeks(b.alasanTolak), opsTeks(b.catatanKondisi), flags.join(",") || null]);
    if (masukStok && baik > 0 && pb.barang_id && !pb.bukan_barang_stok) {
      await postMutasi(k, { nomor: `${nomor}/${++n}`, jenis: "MASUK", sumber: "PENERIMAAN_PO", gudangId: i.gudangId, barangId: pb.barang_id,
        qty: baik, tanggal, refTipe: "PENERIMAAN", refId: id, noDokumen: i.noSjVendor ?? null, pihak: null, keterangan: `Penerimaan ${nomor} dari ${po.nomor}` });
    }
  }
  await catat(k, "penerimaan.catat", "penerimaan", id, { nomor, po: po.nomor, masukStok, tanda, ...i });
  return id;
}

// ------------------------------------------------------------------ retur
export async function ajukanRetur(k: Ktx, penerimaanId: string, i: { tanggal: string; alasan: string; baris: { penerimaanBarisId: string; qty: number }[] }): Promise<string> {
  const pn = (await k.db.query("SELECT * FROM penerimaan WHERE id = $1", [penerimaanId])).rows[0];
  if (!pn) throw new Salah("Penerimaan tidak ditemukan.");
  await wajibIzinGudang(k, "penerimaan.buat", pn.gudang_id);
  // Retur bersamaan atas penerimaan yang sama diproses bergiliran agar batas "diterima baik" tidak terlewati.
  await k.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`retur:${penerimaanId}`]);
  const tanggal = wajibTanggal(i.tanggal);
  const alasan = wajibTeks(i.alasan, "Alasan retur");
  const baris = i.baris.filter((b) => Number(b.qty) > 0);
  if (!baris.length) throw new Salah("Isi jumlah barang yang dikembalikan pada minimal satu baris.");
  const nomor = await nomorBaru(k.db, "RTR", tanggal);
  const r = await k.db.query("INSERT INTO retur (nomor, penerimaan_id, po_id, tanggal, alasan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [nomor, penerimaanId, pn.po_id, tanggal, alasan, k.u.id]);
  const id = r.rows[0].id;
  for (const b of baris) {
    const pnb = (await k.db.query("SELECT * FROM penerimaan_baris WHERE id = $1 AND penerimaan_id = $2", [b.penerimaanBarisId, penerimaanId])).rows[0];
    if (!pnb) throw new Salah("Baris penerimaan tidak cocok.");
    const sudah = Number((await k.db.query(
      `SELECT coalesce(sum(rb.qty),0) AS q FROM retur_baris rb JOIN retur r ON r.id = rb.retur_id
       WHERE rb.penerimaan_baris_id = $1 AND r.status IN ('DIAJUKAN','DISETUJUI')`, [pnb.id])).rows[0].q);
    const qty = wajibPositif(b.qty, "Jumlah retur");
    if (sudah + qty > Number(pnb.qty_baik)) {
      throw new Salah(`Jumlah retur melebihi barang yang diterima baik di penerimaan ini (diterima baik ${Number(pnb.qty_baik)}, sudah/sedang diretur ${sudah}).`);
    }
    await k.db.query("INSERT INTO retur_baris (retur_id, penerimaan_baris_id, po_baris_id, qty) VALUES ($1,$2,$3,$4)", [id, pnb.id, pnb.po_baris_id, qty]);
  }
  await jejakAjukan(k, "RETUR", id);
  await catat(k, "retur.ajukan", "retur", id, { nomor, penerimaan: pn.nomor, baris }, undefined, alasan);
  return id;
}

export async function putusRetur(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null) {
  const r = (await k.db.query(
    `SELECT r.*, pn.gudang_id, pn.masuk_stok, pn.nomor AS penerimaan_nomor, g.site_id FROM retur r JOIN penerimaan pn ON pn.id = r.penerimaan_id
     JOIN gudang g ON g.id = pn.gudang_id WHERE r.id = $1 FOR UPDATE OF r`, [id])).rows[0];
  if (!r) throw new Salah("Retur tidak ditemukan.");
  await putuskan(k, { jenis: "RETUR", tabel: "retur", id, keputusan, catatan, siteId: r.site_id, pelaku: [r.dibuat_oleh] });
  if (keputusan !== "SETUJUI" || !r.masuk_stok) return;
  const baris = (await k.db.query(
    `SELECT rb.qty, pb.barang_id, pb.bukan_barang_stok FROM retur_baris rb JOIN po_baris pb ON pb.id = rb.po_baris_id WHERE rb.retur_id = $1`, [id])).rows;
  let n = 0;
  for (const b of baris) {
    if (!b.barang_id || b.bukan_barang_stok) continue;
    await postMutasi(k, { nomor: `${r.nomor}/${++n}`, jenis: "KELUAR", sumber: "RETUR", gudangId: r.gudang_id, barangId: b.barang_id,
      qty: -Number(b.qty), tanggal: r.tanggal, refTipe: "RETUR", refId: id, keterangan: `Retur ${r.nomor} (penerimaan ${r.penerimaan_nomor})` });
  }
}

// ------------------------------------------------------------------ faktur (lapis 4)
export async function catatFaktur(k: Ktx, poId: string, i: {
  nomorFakturVendor: string; tanggalFaktur: string; diskonDokumen?: number; ppnNilai?: number; biayaTambahan?: number;
  biayaKeterangan?: string | null; totalTertulis?: number | null; baris: (BarisHargaInput & { poBarisId: string })[];
}): Promise<string> {
  await wajibIzin(k, "faktur.buat");
  const po = (await k.db.query("SELECT * FROM po WHERE id = $1 FOR UPDATE", [poId])).rows[0];
  if (!po) throw new Salah("PO tidak ditemukan.");
  if (!["TERBIT", "DITUTUP"].includes(po.status)) throw new Salah("Faktur hanya bisa dicatat untuk PO yang sudah terbit.");
  const penerima = (await k.db.query("SELECT dibuat_oleh FROM penerimaan WHERE po_id = $1", [poId])).rows.map((r) => r.dibuat_oleh);
  if (penerima.includes(k.u.id)) throw new AksesDitolak("Penerima barang tidak bisa mencatat faktur untuk PO yang sama.", "faktur.rangkap");
  const tanggal = wajibTanggal(i.tanggalFaktur, "Tanggal faktur");
  const noVendor = wajibTeks(i.nomorFakturVendor, "Nomor faktur vendor", 100);
  const baris = i.baris.filter((b) => Number(b.qty) > 0);
  if (!baris.length) throw new Salah("Isi jumlah yang ditagih pada minimal satu baris.");
  const ganda = (await k.db.query("SELECT 1 FROM faktur WHERE vendor_id = $1 AND lower(nomor_faktur_vendor) = lower($2) AND status <> 'DITOLAK'", [po.vendor_id, noVendor])).rowCount! > 0;
  const pos = await posisiPO(k, poId);
  const pending = (await k.db.query(
    `SELECT fb.po_baris_id, sum(fb.qty) AS q FROM faktur_baris fb JOIN faktur f ON f.id = fb.faktur_id
     WHERE f.po_id = $1 AND f.status = 'DIAJUKAN' GROUP BY fb.po_baris_id`, [poId])).rows;
  const hargaPO = (await k.db.query(
    `SELECT pbr.po_baris_id, pbr.harga_satuan FROM po_baris_revisi pbr JOIN po_revisi r ON r.id = pbr.po_revisi_id
     WHERE r.po_id = $1 AND r.revisi_no = $2`, [poId, po.revisi_berlaku])).rows;
  const hitungan = baris.map((b) => {
    const h = barisHarga(b);
    const p = pos.get(b.poBarisId);
    if (!p) throw new Salah("Baris faktur tidak cocok dengan PO ini.");
    const hp = Number(hargaPO.find((x) => x.po_baris_id === b.poBarisId)?.harga_satuan ?? NaN);
    const flags: string[] = [];
    if (Number.isFinite(hp) && hp !== h.harga) flags.push("HARGA_BEDA");
    const sedang = Number(pending.find((x) => x.po_baris_id === b.poBarisId)?.q ?? 0);
    if (p.ditagih + sedang + h.qty > p.baik - p.dikembalikan) flags.push("QTY_MELEBIHI_DITERIMA");
    return { b, h, hp: Number.isFinite(hp) ? hp : null, flags };
  });
  const d = wajibNonNegatif(i.diskonDokumen, "Diskon dokumen");
  const ppn = wajibNonNegatif(i.ppnNilai, "PPN");
  const bt = wajibNonNegatif(i.biayaTambahan, "Biaya tambahan");
  const t = total(hitungan.map((x) => x.h.subtotal), d, ppn, bt);
  const nomor = await nomorBaru(k.db, "FKT", tanggal);
  const r = await k.db.query(
    `INSERT INTO faktur (nomor, po_id, vendor_id, nomor_faktur_vendor, tanggal_faktur, diskon_dokumen, ppn_nilai, biaya_tambahan, biaya_keterangan, total_hitung, total_tertulis, kemungkinan_ganda, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [nomor, poId, po.vendor_id, noVendor, tanggal, d, ppn, bt, opsTeks(i.biayaKeterangan, 200), t, i.totalTertulis ?? null, ganda, k.u.id]);
  const id = r.rows[0].id;
  for (const x of hitungan) {
    await k.db.query(
      `INSERT INTO faktur_baris (faktur_id, po_baris_id, qty, harga_satuan, diskon_bentuk, diskon_nilai, diskon_rupiah, subtotal, harga_po, tanda_selisih)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, x.b.poBarisId, x.h.qty, x.h.harga, x.b.diskonBentuk || null, Number(x.b.diskonNilai || 0), x.h.diskonRupiah, x.h.subtotal, x.hp, x.flags.join(",") || null]);
  }
  await jejakAjukan(k, "FAKTUR", id);
  await catat(k, "faktur.catat", "faktur", id, { nomor, po: po.nomor, total: t, ganda, totalBeda: totalBeda(t, i.totalTertulis ?? null) });
  return id;
}

export async function putusFaktur(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null) {
  const f = (await k.db.query("SELECT f.*, po.site_tujuan_id FROM faktur f JOIN po ON po.id = f.po_id WHERE f.id = $1 FOR UPDATE OF f", [id])).rows[0];
  if (!f) throw new Salah("Faktur tidak ditemukan.");
  await putuskan(k, { jenis: "FAKTUR", tabel: "faktur", id, keputusan, catatan, siteId: f.site_tujuan_id, pelaku: [f.dibuat_oleh] });
}

export async function catatNota(k: Ktx, fakturId: string, i: { jenis: "KREDIT" | "DEBIT"; nomorVendor?: string | null; tanggal: string; alasan: string; baris: { fakturBarisId: string; returBarisId?: string | null; qty?: number; nilai: number }[] }): Promise<string> {
  await wajibIzin(k, "faktur.buat");
  const f = (await k.db.query("SELECT * FROM faktur WHERE id = $1", [fakturId])).rows[0];
  if (!f) throw new Salah("Faktur asal tidak ditemukan.");
  if (f.status !== "DISETUJUI") throw new Salah("Nota hanya bisa merujuk faktur yang sudah disetujui.");
  if (!["KREDIT", "DEBIT"].includes(i.jenis)) throw new Salah("Pilih jenis nota: kredit atau debit.");
  const tanggal = wajibTanggal(i.tanggal);
  const alasan = wajibTeks(i.alasan, "Alasan");
  const baris = i.baris.filter((b) => Number(b.nilai) > 0);
  if (!baris.length) throw new Salah("Isi nilai nota pada minimal satu baris faktur.");
  const nomor = await nomorBaru(k.db, i.jenis === "KREDIT" ? "NK" : "ND", tanggal);
  const r = await k.db.query("INSERT INTO nota (nomor, faktur_id, jenis, nomor_vendor, tanggal, alasan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [nomor, fakturId, i.jenis, opsTeks(i.nomorVendor, 100), tanggal, alasan, k.u.id]);
  const id = r.rows[0].id;
  for (const b of baris) {
    const fb = (await k.db.query("SELECT * FROM faktur_baris WHERE id = $1 AND faktur_id = $2", [b.fakturBarisId, fakturId])).rows[0];
    if (!fb) throw new Salah("Baris nota harus merujuk baris faktur asal.");
    if (b.returBarisId) {
      const rb = (await k.db.query("SELECT 1 FROM retur_baris WHERE id = $1 AND po_baris_id = $2", [b.returBarisId, fb.po_baris_id])).rowCount;
      if (!rb) throw new Salah("Baris retur tidak cocok dengan baris faktur.");
    }
    await k.db.query("INSERT INTO nota_baris (nota_id, faktur_baris_id, retur_baris_id, qty, nilai) VALUES ($1,$2,$3,$4,$5)",
      [id, fb.id, b.returBarisId || null, wajibNonNegatif(b.qty, "Jumlah"), wajibPositif(b.nilai, "Nilai")]);
  }
  await jejakAjukan(k, "NOTA", id);
  await catat(k, "nota.catat", "nota", id, { nomor, faktur: f.nomor, jenis: i.jenis, baris }, undefined, alasan);
  return id;
}

export async function putusNota(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null) {
  const n = (await k.db.query("SELECT n.*, po.site_tujuan_id FROM nota n JOIN faktur f ON f.id = n.faktur_id JOIN po ON po.id = f.po_id WHERE n.id = $1 FOR UPDATE OF n", [id])).rows[0];
  if (!n) throw new Salah("Nota tidak ditemukan.");
  await putuskan(k, { jenis: "NOTA", tabel: "nota", id, keputusan, catatan, siteId: n.site_tujuan_id, pelaku: [n.dibuat_oleh] });
}

/** Riwayat pembelian satu barang: lapis harga ditampilkan terpisah (arsitektur §6.3.9). */
export async function riwayatPembelianBarang(k: Ktx, barangId: string) {
  await wajibIzin(k, "po.lihat");
  const penawaran = (await k.db.query(
    `SELECT pn.nomor, pn.tanggal, v.nama AS vendor, b.qty, b.harga_satuan, b.diskon_rupiah, b.subtotal
     FROM penawaran_baris b JOIN penawaran pn ON pn.id = b.penawaran_id JOIN vendor v ON v.id = pn.vendor_id
     WHERE b.barang_id = $1 ORDER BY pn.tanggal DESC LIMIT 50`, [barangId])).rows;
  const po = (await k.db.query(
    `SELECT po.id AS po_id, po.nomor, po.tanggal, po.status, v.nama AS vendor, r.revisi_no, pbr.qty, pbr.harga_satuan, pbr.diskon_rupiah, pbr.subtotal
     FROM po_baris pb JOIN po ON po.id = pb.po_id JOIN vendor v ON v.id = po.vendor_id
     JOIN po_revisi r ON r.po_id = po.id AND r.status = 'DISETUJUI' JOIN po_baris_revisi pbr ON pbr.po_revisi_id = r.id AND pbr.po_baris_id = pb.id
     WHERE pb.barang_id = $1 ORDER BY po.tanggal DESC, r.revisi_no DESC LIMIT 100`, [barangId])).rows;
  const faktur = (await k.db.query(
    `SELECT f.nomor, f.nomor_faktur_vendor, f.tanggal_faktur, f.status, v.nama AS vendor, po.nomor AS po_nomor, fb.qty, fb.harga_satuan, fb.harga_po, fb.subtotal, fb.tanda_selisih
     FROM faktur_baris fb JOIN faktur f ON f.id = fb.faktur_id JOIN po_baris pb ON pb.id = fb.po_baris_id JOIN po ON po.id = f.po_id
     JOIN vendor v ON v.id = f.vendor_id WHERE pb.barang_id = $1 ORDER BY f.tanggal_faktur DESC LIMIT 100`, [barangId])).rows;
  return saringHarga(k, { penawaran, po, faktur });
}
