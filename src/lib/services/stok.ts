import { Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { cakupanGudang } from "../izin";
import { nilaiPengaturan } from "./pengaturan";
import { putuskan, jejakAjukan, type Keputusan } from "./putusan";
import {
  catat, lokasiGudang, opsTeks, semuaLokasi, wajibIzin, wajibIzinGudang, wajibPositif, wajibTanggal, wajibTeks, type Ktx,
} from "./konteks";
import { batasHal } from "../paginasi";

export interface PostMutasi {
  nomor: string; jenis: "MASUK" | "KELUAR" | "PENYESUAIAN" | "PEMBALIKAN";
  sumber: "MANUAL" | "PENERIMAAN_PO" | "RETUR" | "SURAT_JALAN" | "KOREKSI";
  gudangId: string; barangId: string; qty: number; tanggal: string;
  refTipe?: string; refId?: string; membalikId?: string; pihak?: string | null; noDokumen?: string | null; keterangan?: string | null;
}

/**
 * Satu-satunya jalan menulis ke ledger stok. Mengunci pasangan gudang×barang
 * agar pemeriksaan saldo tidak balapan, lalu menolak saldo negatif bila
 * pengaturan stok_negatif = TOLAK (default sementara, TERTUNDA Q-INV-3).
 */
export async function postMutasi(k: Ktx, m: PostMutasi): Promise<string> {
  const b = await k.db.query("SELECT nama FROM barang WHERE id = $1", [m.barangId]);
  if (!b.rowCount) throw new Salah("Barang tidak ditemukan.");
  await k.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${m.gudangId}:${m.barangId}`]);
  if (m.qty < 0) {
    const aturan = await nilaiPengaturan<{ mode: string }>(k.db, "stok_negatif");
    if (aturan.mode === "TOLAK") {
      const s = await k.db.query("SELECT coalesce(sum(qty),0) AS saldo FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2", [m.gudangId, m.barangId]);
      const saldo = Number(s.rows[0].saldo);
      if (saldo + m.qty < 0) {
        throw new Salah(`Stok "${b.rows[0].nama}" tidak cukup. Sisa di gudang: ${saldo}, yang akan dikeluarkan: ${-m.qty}. Periksa jumlahnya, atau catat barang masuk lebih dulu.`);
      }
    }
  }
  const r = await k.db.query(
    `INSERT INTO stok_mutasi (nomor, jenis, sumber, gudang_id, barang_id, qty, tanggal, ref_tipe, ref_id, membalik_id, pihak, no_dokumen, keterangan, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [m.nomor, m.jenis, m.sumber, m.gudangId, m.barangId, m.qty, m.tanggal, m.refTipe ?? null, m.refId ?? null,
      m.membalikId ?? null, m.pihak ?? null, m.noDokumen ?? null, m.keterangan ?? null, k.u.id]);
  return r.rows[0].id;
}

export interface InputMutasiManual {
  jenis: "MASUK" | "KELUAR"; gudangId: string; tanggal: string;
  pihak?: string | null; noDokumen?: string | null; keterangan?: string | null;
  baris: { barangId: string; qty: number }[];
}

/** Catat Barang Masuk / Catat Barang Keluar (tanpa PO / tanpa surat jalan). */
export async function catatMutasiManual(k: Ktx, i: InputMutasiManual): Promise<string> {
  const izin = i.jenis === "MASUK" ? "stok.masuk.buat" : "stok.keluar.buat";
  await wajibIzinGudang(k, izin, i.gudangId);
  const tanggal = wajibTanggal(i.tanggal);
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu barang.");
  if (i.baris.length > 100) throw new Salah("Maksimal 100 barang per catatan.");
  const ids = new Set<string>();
  for (const b of i.baris) {
    if (ids.has(b.barangId)) throw new Salah("Barang yang sama muncul dua kali. Gabungkan jumlahnya di satu baris.");
    ids.add(b.barangId);
  }
  const nomor = await nomorBaru(k.db, i.jenis === "MASUK" ? "BM" : "BK", tanggal);
  let n = 0;
  for (const b of i.baris) {
    const qty = wajibPositif(b.qty, "Jumlah");
    await postMutasi(k, {
      nomor: `${nomor}/${++n}`, jenis: i.jenis, sumber: "MANUAL", gudangId: i.gudangId, barangId: b.barangId,
      qty: i.jenis === "MASUK" ? qty : -qty, tanggal, refTipe: "MANUAL", pihak: opsTeks(i.pihak, 200),
      noDokumen: opsTeks(i.noDokumen, 100), keterangan: opsTeks(i.keterangan),
    });
  }
  await catat(k, i.jenis === "MASUK" ? "stok.masuk" : "stok.keluar", "stok_mutasi", nomor, { gudangId: i.gudangId, tanggal, baris: i.baris });
  return nomor;
}

/** Ajukan penyesuaian stok (mis. hasil opname). Masuk ledger hanya setelah disetujui orang lain. */
export async function ajukanPenyesuaian(k: Ktx, i: { gudangId: string; tanggal: string; alasan: string; baris: { barangId: string; qty: number; keterangan?: string }[] }): Promise<string> {
  await wajibIzinGudang(k, "koreksi.buat", i.gudangId);
  const tanggal = wajibTanggal(i.tanggal);
  const alasan = wajibTeks(i.alasan, "Alasan");
  if (!i.baris.length) throw new Salah("Tambahkan minimal satu barang.");
  const nomor = await nomorBaru(k.db, "KS", tanggal);
  const r = await k.db.query(
    `INSERT INTO koreksi_stok (nomor, tipe, gudang_id, tanggal, alasan, dibuat_oleh) VALUES ($1,'PENYESUAIAN',$2,$3,$4,$5) RETURNING id`,
    [nomor, i.gudangId, tanggal, alasan, k.u.id]);
  const id = r.rows[0].id;
  for (const b of i.baris) {
    const q = Number(b.qty);
    if (!Number.isFinite(q) || q === 0) throw new Salah("Selisih tiap barang harus diisi (positif = tambah, negatif = kurang).");
    await k.db.query("INSERT INTO koreksi_stok_baris (koreksi_id, barang_id, qty, keterangan) VALUES ($1,$2,$3,$4)", [id, b.barangId, q, opsTeks(b.keterangan)]);
  }
  await jejakAjukan(k, "KOREKSI_STOK", id);
  await catat(k, "koreksi.ajukan", "koreksi_stok", id, { nomor, tipe: "PENYESUAIAN", baris: i.baris }, undefined, alasan);
  return id;
}

/** Ajukan pembalikan satu pergerakan stok manual yang salah catat. */
export async function ajukanPembalikan(k: Ktx, mutasiId: string, alasanInput: string): Promise<string> {
  const m = await k.db.query("SELECT * FROM stok_mutasi WHERE id = $1", [mutasiId]);
  if (!m.rowCount) throw new Salah("Pergerakan stok tidak ditemukan.");
  const asal = m.rows[0];
  await wajibIzinGudang(k, "koreksi.buat", asal.gudang_id);
  if (asal.sumber !== "MANUAL") throw new Salah("Hanya catatan barang masuk/keluar manual yang bisa dibalik di sini. Dokumen lain dikoreksi lewat dokumennya.");
  // Kunci per pergerakan: pengajuan bersamaan untuk pergerakan yang sama diproses bergiliran,
  // sehingga pemeriksaan "sudah diajukan" di bawah tidak bisa dilewati dua permintaan sekaligus.
  await k.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`pembalikan:${mutasiId}`]);
  const ada = await k.db.query(
    `SELECT 1 FROM stok_mutasi WHERE membalik_id = $1 UNION ALL
     SELECT 1 FROM koreksi_stok WHERE mutasi_asal_id = $1 AND status = 'DIAJUKAN'`, [mutasiId]);
  if (ada.rowCount) throw new Salah("Pergerakan ini sudah dibalik atau sedang diajukan untuk dibalik.");
  const alasan = wajibTeks(alasanInput, "Alasan");
  const nomor = await nomorBaru(k.db, "KS");
  const r = await k.db.query(
    `INSERT INTO koreksi_stok (nomor, tipe, gudang_id, tanggal, alasan, mutasi_asal_id, dibuat_oleh)
     VALUES ($1,'PEMBALIKAN',$2, (now() AT TIME ZONE 'Asia/Jakarta')::date, $3, $4, $5) RETURNING id`,
    [nomor, asal.gudang_id, alasan, mutasiId, k.u.id]);
  const id = r.rows[0].id;
  await k.db.query("INSERT INTO koreksi_stok_baris (koreksi_id, barang_id, qty) VALUES ($1,$2,$3)", [id, asal.barang_id, -Number(asal.qty)]);
  await jejakAjukan(k, "KOREKSI_STOK", id);
  await catat(k, "koreksi.ajukan", "koreksi_stok", id, { nomor, tipe: "PEMBALIKAN", mutasi: asal.nomor }, undefined, alasan);
  return id;
}

export async function putusKoreksi(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null): Promise<void> {
  const r = await k.db.query("SELECT ks.*, g.site_id FROM koreksi_stok ks JOIN gudang g ON g.id = ks.gudang_id WHERE ks.id = $1 FOR UPDATE OF ks", [id]);
  if (!r.rowCount) throw new Salah("Dokumen koreksi tidak ditemukan.");
  const ks = r.rows[0];
  if (keputusan === "SETUJUI" && ks.tipe === "PEMBALIKAN" && ks.mutasi_asal_id) {
    const sudah = await k.db.query("SELECT 1 FROM stok_mutasi WHERE membalik_id = $1", [ks.mutasi_asal_id]);
    if (sudah.rowCount) throw new Salah("Pergerakan stok ini sudah dibalik oleh koreksi lain. Tolak pengajuan ini.");
  }
  await putuskan(k, { jenis: "KOREKSI_STOK", tabel: "koreksi_stok", id, keputusan, catatan, siteId: ks.site_id, pelaku: [ks.dibuat_oleh] });
  if (keputusan !== "SETUJUI") return;
  const baris = await k.db.query("SELECT * FROM koreksi_stok_baris WHERE koreksi_id = $1", [id]);
  let n = 0;
  for (const b of baris.rows) {
    await postMutasi(k, {
      nomor: `${ks.nomor}/${++n}`, jenis: ks.tipe, sumber: "KOREKSI", gudangId: ks.gudang_id, barangId: b.barang_id,
      qty: Number(b.qty), tanggal: ks.tanggal, refTipe: "KOREKSI_STOK", refId: id,
      membalikId: ks.tipe === "PEMBALIKAN" ? ks.mutasi_asal_id : undefined, keterangan: ks.alasan,
    });
  }
}

/** Sisa stok per gudang × barang, disaring sesuai cakupan pengguna. */
export async function daftarSaldo(k: Ktx, f: { gudangId?: string; cari?: string }) {
  await wajibIzin(k, "stok.lihat");
  const cak = cakupanGudang(k.u, "stok.lihat", await semuaLokasi(k.db));
  const r = await k.db.query(
    `SELECT b.id AS barang_id, b.kode, b.nama, b.part_number, s.kode AS satuan, g.id AS gudang_id, g.nama AS gudang,
            coalesce(ss.saldo,0) AS saldo, ss.terakhir, b.batas_min, b.batas_rop, b.batas_max
     FROM stok_saldo ss JOIN barang b ON b.id = ss.barang_id JOIN gudang g ON g.id = ss.gudang_id JOIN satuan s ON s.id = b.satuan_id
     WHERE ($1::uuid[] IS NULL OR g.id = ANY($1)) AND ($2::uuid IS NULL OR g.id = $2)
       AND ($3::text IS NULL OR b.nama ILIKE '%'||$3||'%' OR b.kode ILIKE '%'||$3||'%' OR b.part_number ILIKE '%'||$3||'%')
     ORDER BY b.nama, g.nama LIMIT 500`,
    [cak === "SEMUA" ? null : cak, f.gudangId || null, f.cari?.trim() || null]);
  return r.rows;
}

export async function riwayatMutasi(k: Ktx, f: { gudangId?: string; barangId?: string; dari?: string; sampai?: string; batas?: number }) {
  await wajibIzin(k, "stok.lihat");
  const cak = cakupanGudang(k.u, "stok.lihat", await semuaLokasi(k.db));
  const r = await k.db.query(
    `SELECT m.*, b.kode AS barang_kode, b.nama AS barang_nama, s.kode AS satuan, g.nama AS gudang, p.nama_tampil AS oleh,
            (SELECT nomor FROM stok_mutasi x WHERE x.membalik_id = m.id) AS dibalik_oleh_nomor,
            (SELECT nomor FROM stok_mutasi x WHERE x.id = m.membalik_id) AS membalik_nomor
     FROM stok_mutasi m JOIN barang b ON b.id = m.barang_id JOIN satuan s ON s.id = b.satuan_id
     JOIN gudang g ON g.id = m.gudang_id JOIN pengguna_nama p ON p.id = m.dibuat_oleh
     WHERE ($1::uuid[] IS NULL OR m.gudang_id = ANY($1)) AND ($2::uuid IS NULL OR m.gudang_id = $2)
       AND ($3::uuid IS NULL OR m.barang_id = $3) AND ($4::date IS NULL OR m.tanggal >= $4) AND ($5::date IS NULL OR m.tanggal <= $5)
     ORDER BY m.tanggal DESC, m.dibuat_pada DESC LIMIT $6`,
    [cak === "SEMUA" ? null : cak, f.gudangId || null, f.barangId || null, f.dari || null, f.sampai || null, Math.min(f.batas ?? 200, 2000)]);
  return r.rows;
}

export async function daftarKoreksi(k: Ktx, f: { status?: string; cari?: string; halaman?: number } = {}) {
  await wajibIzin(k, "stok.lihat");
  const cak = cakupanGudang(k.u, "stok.lihat", await semuaLokasi(k.db));
  const r = await k.db.query(
    `SELECT ks.*, count(*) OVER () AS total_baris, g.nama AS gudang, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus,
            (SELECT count(*) FROM koreksi_stok_baris WHERE koreksi_id = ks.id) AS jumlah_baris
     FROM koreksi_stok ks JOIN gudang g ON g.id = ks.gudang_id JOIN pengguna_nama p ON p.id = ks.dibuat_oleh
     LEFT JOIN pengguna_nama q ON q.id = ks.diputus_oleh
     WHERE ($1::uuid[] IS NULL OR ks.gudang_id = ANY($1)) AND ($2::text IS NULL OR ks.status = $2)
       AND ($3::text IS NULL OR ks.nomor ILIKE '%'||$3||'%' OR ks.alasan ILIKE '%'||$3||'%' OR g.nama ILIKE '%'||$3||'%')
     ORDER BY ks.dibuat_pada DESC ${batasHal(f.halaman, 200)}`, [cak === "SEMUA" ? null : cak, f.status || null, f.cari?.trim() || null]);
  return r.rows;
}

/** Jumlah koreksi stok per status dalam cakupan gudang yang sama seperti daftarKoreksi. */
export async function ringkasKoreksi(k: Ktx): Promise<Record<string, number>> {
  await wajibIzin(k, "stok.lihat");
  const cak = cakupanGudang(k.u, "stok.lihat", await semuaLokasi(k.db));
  const r = await k.db.query("SELECT status, count(*)::int AS n FROM koreksi_stok WHERE ($1::uuid[] IS NULL OR gudang_id = ANY($1)) GROUP BY status", [cak === "SEMUA" ? null : cak]);
  return Object.fromEntries(r.rows.map((x) => [x.status, Number(x.n)]));
}

export async function detailKoreksi(k: Ktx, id: string) {
  await wajibIzin(k, "stok.lihat");
  const r = await k.db.query(
    `SELECT ks.*, g.nama AS gudang, g.site_id, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus, m.nomor AS mutasi_asal_nomor
     FROM koreksi_stok ks JOIN gudang g ON g.id = ks.gudang_id JOIN pengguna_nama p ON p.id = ks.dibuat_oleh
     LEFT JOIN pengguna_nama q ON q.id = ks.diputus_oleh LEFT JOIN stok_mutasi m ON m.id = ks.mutasi_asal_id WHERE ks.id = $1`, [id]);
  if (!r.rowCount) return null;
  await lokasiGudang(k.db, r.rows[0].gudang_id);
  const baris = await k.db.query(
    `SELECT kb.*, b.kode, b.nama, s.kode AS satuan FROM koreksi_stok_baris kb JOIN barang b ON b.id = kb.barang_id
     JOIN satuan s ON s.id = b.satuan_id WHERE kb.koreksi_id = $1`, [id]);
  return { ...r.rows[0], baris: baris.rows };
}
