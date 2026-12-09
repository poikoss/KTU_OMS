import { AksesDitolak, Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { bolehDiSite, bolehMemutus, cakupanSite, punya } from "../izin";
import { jejakAjukan, putuskan, type Keputusan } from "./putusan";
import { catat, opsTeks, petaGudangSite, semuaLokasi, wajibIzin, wajibIzinSite, wajibTanggal, wajibTeks, type Ktx } from "./konteks";
import { pilihanDriver } from "./master";
import { nilaiPengaturan } from "./pengaturan";
import type { Db } from "../db";

// Modul insentif: STRUKTUR SAJA. Perhitungan nilai insentif TIDAK aktif sampai KTU
// mengonfirmasi tarif, target, rumus, identitas driver, dan pengecualian (Q-INC-*).
export const PERHITUNGAN_AKTIF = false;

export interface NilaiRitase { tanggal: string; driverKaryawanId?: string | null; unit: string; jumlahRit: number; jamKerja?: number | null; catatan?: string | null }

/** Validasi nilai satu catatan ritase; dipakai sama persis untuk catat baru dan koreksi "ubah". */
async function nilaiRitase(k: Ktx, i: NilaiRitase) {
  const tanggal = wajibTanggal(i.tanggal);
  const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  if (tanggal > hariIni) throw new Salah("Tanggal ritase tidak boleh di masa depan.");
  const rit = Number(i.jumlahRit);
  if (!Number.isInteger(rit) || rit < 0 || rit > 200) throw new Salah("Jumlah ritase harus bilangan bulat 0–200.");
  const jam = i.jamKerja === null || i.jamKerja === undefined || (i.jamKerja as unknown) === "" ? null : Number(i.jamKerja);
  if (jam !== null && (!Number.isFinite(jam) || jam < 0 || jam > 24)) throw new Salah("Jam kerja harus antara 0 dan 24.");
  if (!i.driverKaryawanId) throw new Salah("Pilih driver dari data karyawan (driver dicatat dengan ID, bukan nama).");
  const d = await k.db.query("SELECT 1 FROM karyawan WHERE id = $1 AND status_aktif = 'AKTIF'", [i.driverKaryawanId]);
  if (!d.rowCount) throw new Salah("Driver tidak ditemukan di data karyawan aktif.");
  return { tanggal, driver: i.driverKaryawanId, unit: wajibTeks(i.unit, "Unit", 40), rit, jam, catatan: opsTeks(i.catatan) };
}

export async function catatRitase(k: Ktx, i: NilaiRitase & { siteId: string }) {
  await wajibIzinSite(k, "ritase.buat", i.siteId);
  const v = await nilaiRitase(k, i);
  await kunciPeriodeBersama(k.db);
  const kunci = await periodeTerkunci(k.db, v.tanggal);
  if (kunci) throw new Salah(`Periode insentif ${kunci} sudah ditutup; ritase bertanggal di dalamnya tidak bisa dicatat lagi.`);
  const r = await k.db.query(
    `INSERT INTO ritase (tanggal, site_id, driver_karyawan_id, unit, jumlah_rit, jam_kerja, catatan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [v.tanggal, i.siteId, v.driver, v.unit, v.rit, v.jam, v.catatan, k.u.id]);
  await catat(k, "ritase.catat", "ritase", r.rows[0].id, i);
  return r.rows[0].id as string;
}

/**
 * Batas pengajuan koreksi (hari sejak tanggal ritase) dari Pengaturan; null = tanpa batas.
 * Nilai yang tidak dikenali menolak koreksi (gagal tertutup), bukan dianggap tanpa batas.
 */
export async function batasKoreksiRitase(db: Db): Promise<number | null> {
  const v = await nilaiPengaturan<{ mode?: string; hari?: unknown }>(db, "batas_koreksi_ritase");
  if (v?.mode === "TANPA_BATAS") return null;
  if (v?.mode === "HARI" && Number.isInteger(v.hari) && (v.hari as number) >= 0) return v.hari as number;
  throw new Salah("Pengaturan batas waktu koreksi ritase tidak dikenali. Minta Admin memeriksa halaman Pengaturan.");
}
const UMUR_HARI = "((now() AT TIME ZONE 'Asia/Jakarta')::date - r.tanggal)";
const HARI_INI_WIB = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// ---------------------------------------------------------------- kaitan dengan periode
/**
 * Operasi ritase (catat, ajukan/putus koreksi) memegang kunci bersama; menutup periode memegang kunci
 * eksklusif. Dengan begitu koreksi tidak bisa "menyelinap" ke periode yang sedang ditutup.
 */
const kunciPeriodeBersama = (db: Db) => db.query("SELECT pg_advisory_xact_lock_shared(hashtext('periode-insentif'))");
const kunciPeriodeEksklusif = (db: Db) => db.query("SELECT pg_advisory_xact_lock(hashtext('periode-insentif'))");

/** Kebijakan kaitan ritase–periode tertutup (Pengaturan, TERTUNDA Q-INC). Nilai tak dikenali = KUNCI. */
export async function kaitanPeriode(db: Db): Promise<{ mode: "TIDAK_DIKAITKAN" | "KUNCI"; dikenali: boolean }> {
  const v = await nilaiPengaturan<{ mode?: string }>(db, "koreksi_ritase_periode").catch(() => null);
  if (v?.mode === "TIDAK_DIKAITKAN" || v?.mode === "KUNCI") return { mode: v.mode, dikenali: true };
  return { mode: "KUNCI", dikenali: false };
}

/** Kode periode tertutup yang mengunci tanggal ini (sesuai pengaturan), atau null. */
async function periodeTerkunci(db: Db, tanggal: string | null): Promise<string | null> {
  if (!tanggal) return null;
  return (await db.query("SELECT periode_terkunci($1::date) AS kode", [tanggal])).rows[0].kode ?? null;
}

// Status efektif satu ritase, dihitung dari koreksinya (catatan asli tidak pernah diubah).
/** Status ritase dari koreksi yang disetujui/diajukan (alias tabel ritase harus `r`). Dipakai juga di Beranda. */
export const STATUS_RITASE = `CASE
    WHEN EXISTS (SELECT 1 FROM koreksi_ritase x WHERE x.ritase_id = r.id AND x.status = 'DISETUJUI' AND x.jenis = 'BATAL') THEN 'DIBATALKAN'
    WHEN EXISTS (SELECT 1 FROM koreksi_ritase x WHERE x.ritase_id = r.id AND x.status = 'DISETUJUI' AND x.jenis = 'UBAH') THEN 'DIGANTI'
    WHEN EXISTS (SELECT 1 FROM koreksi_ritase x WHERE x.ritase_id = r.id AND x.status = 'DIAJUKAN') THEN 'KOREKSI_DIAJUKAN'
    ELSE 'BERLAKU' END`;

/** Isian formulir catat ritase: site sesuai cakupan izin ritase.buat, dan daftar karyawan aktif. */
export async function pilihanRitase(k: Ktx) {
  await wajibIzin(k, "ritase.buat");
  const sites = (await k.db.query("SELECT id, kode, nama FROM site WHERE aktif ORDER BY nama")).rows as { id: string; kode: string; nama: string }[];
  const c = cakupanSite(k.u, "ritase.buat", await semuaLokasi(k.db), sites.map((x) => x.id));
  return { site: c === "SEMUA" ? sites : sites.filter((x) => c.includes(x.id)), driver: await pilihanDriver(k) };
}

export async function daftarRitase(k: Ktx, f: { dari?: string; sampai?: string }) {
  await wajibIzin(k, "insentif.lihat");
  if (f.dari) wajibTanggal(f.dari, "Tanggal awal");
  if (f.sampai) wajibTanggal(f.sampai, "Tanggal akhir");
  if (f.dari && f.sampai && f.sampai < f.dari) throw new Salah("Tanggal akhir harus sesudah tanggal awal.");
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id);
  const c = cakupanSite(k.u, "insentif.lihat", await semuaLokasi(k.db), sites);
  return (await k.db.query(
    `SELECT r.*, ${STATUS_RITASE} AS status_ritase, s.nama AS site, kr.nama AS driver, kr.nomor_karyawan, p.nama_tampil AS pencatat FROM ritase r JOIN site s ON s.id = r.site_id
     LEFT JOIN karyawan kr ON kr.id = r.driver_karyawan_id JOIN pengguna_nama p ON p.id = r.dibuat_oleh
     WHERE ($1::uuid[] IS NULL OR r.site_id = ANY($1)) AND ($2::date IS NULL OR r.tanggal >= $2) AND ($3::date IS NULL OR r.tanggal <= $3)
     ORDER BY r.tanggal DESC, r.dibuat_pada DESC LIMIT 500`, [c === "SEMUA" ? null : c, f.dari || null, f.sampai || null])).rows;
}

export async function daftarPeriode(k: Ktx) {
  await wajibIzin(k, "insentif.lihat");
  return (await k.db.query(
    `SELECT p.*, koreksi_menunggu_periode(p.id) AS koreksi_menunggu,
            (SELECT t.nomor FROM penutupan_periode t WHERE t.periode_id = p.id AND t.status = 'DIAJUKAN') AS penutupan_diajukan
     FROM insentif_periode p ORDER BY p.mulai DESC`)).rows;
}

export async function buatPeriode(k: Ktx, i: { kode: string; mulai: string; selesai: string }) {
  await wajibIzin(k, "konfigurasi.kelola");
  const mulai = wajibTanggal(i.mulai, "Tanggal mulai"), selesai = wajibTanggal(i.selesai, "Tanggal selesai");
  if (selesai < mulai) throw new Salah("Tanggal selesai harus sesudah tanggal mulai.");
  const bentrok = await k.db.query("SELECT kode FROM insentif_periode WHERE daterange(mulai, selesai, '[]') && daterange($1::date, $2::date, '[]') LIMIT 1", [mulai, selesai]);
  if (bentrok.rowCount) throw new Salah(`Rentang tanggal tumpang tindih dengan periode ${bentrok.rows[0].kode}. Satu tanggal hanya boleh masuk satu periode.`);
  const r = await k.db.query("INSERT INTO insentif_periode (kode, mulai, selesai, dibuat_oleh) VALUES ($1,$2,$3,$4) RETURNING id", [wajibTeks(i.kode, "Kode periode", 20), mulai, selesai, k.u.id]);
  await catat(k, "insentif.periode.buat", "insentif_periode", r.rows[0].id, i);
}

// ---------------------------------------------------------------- versi aturan
export async function daftarAturan(k: Ktx, kode?: string) {
  await wajibIzin(k, "insentif.lihat");
  const rows = (await k.db.query(
    `SELECT a.*, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus FROM aturan_versi a JOIN pengguna_nama p ON p.id = a.dibuat_oleh
     LEFT JOIN pengguna_nama q ON q.id = a.diputus_oleh WHERE ($1::text IS NULL OR a.kode_aturan = $1) ORDER BY a.kode_aturan, a.versi DESC`, [kode || null])).rows;
  return rows.map((r) => {
    const c = r.status === "DIAJUKAN" ? bolehMemutus(k.u, "ATURAN", null, [r.dibuat_oleh]) : { ok: false };
    return { ...r, nilai: punya(k.u, "harga.lihat") ? r.nilai : null, bolehPutus: c.ok, alasanPutus: "alasan" in c ? c.alasan : undefined };
  });
}

/**
 * Mengajukan versi aturan baru. Tidak berlaku surut; periode yang tumpang
 * tindih dengan versi disetujui pada cakupan yang sama ditolak (arsitektur §6.5).
 */
export async function ajukanAturan(k: Ktx, i: { kodeAturan: string; cakupan?: string; nilai: unknown; berlakuMulai: string; berlakuSampai?: string | null; alasan: string }) {
  await wajibIzin(k, "konfigurasi.kelola");
  const mulai = wajibTanggal(i.berlakuMulai, "Berlaku mulai");
  const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  if (mulai < hariIni) throw new Salah("Aturan tidak boleh berlaku surut. Pilih tanggal mulai hari ini atau sesudahnya.");
  const sampai = i.berlakuSampai || null;
  if (sampai && sampai < mulai) throw new Salah("Tanggal akhir harus sesudah tanggal mulai.");
  const kode = wajibTeks(i.kodeAturan, "Kode aturan", 60);
  const cakupan = (i.cakupan || "SEMUA").trim();
  const bentrok = await k.db.query(
    `SELECT versi FROM aturan_versi WHERE kode_aturan = $1 AND cakupan = $2 AND status IN ('DISETUJUI','DIAJUKAN')
     AND daterange(berlaku_mulai, coalesce(berlaku_sampai + 1, 'infinity'::date)) && daterange($3::date, coalesce($4::date + 1, 'infinity'::date))`,
    [kode, cakupan, mulai, sampai]);
  if (bentrok.rowCount) throw new Salah(`Periode berlaku tumpang tindih dengan versi ${bentrok.rows[0].versi}. Atur tanggal akhir versi lama atau pilih tanggal lain.`);
  const v = (await k.db.query("SELECT coalesce(max(versi),0)+1 AS v FROM aturan_versi WHERE kode_aturan = $1", [kode])).rows[0].v;
  const r = await k.db.query(
    `INSERT INTO aturan_versi (kode_aturan, versi, cakupan, nilai, berlaku_mulai, berlaku_sampai, alasan, dibuat_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [kode, v, cakupan, JSON.stringify(i.nilai ?? {}), mulai, sampai, wajibTeks(i.alasan, "Alasan"), k.u.id]);
  await jejakAjukan(k, "ATURAN", r.rows[0].id);
  await catat(k, "aturan.ajukan", "aturan_versi", r.rows[0].id, { kode, versi: v, cakupan, mulai, sampai });
  return r.rows[0].id;
}

export async function putusAturan(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null) {
  const a = (await k.db.query("SELECT * FROM aturan_versi WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!a) throw new Salah("Versi aturan tidak ditemukan.");
  await putuskan(k, { jenis: "ATURAN", tabel: "aturan_versi", id, keputusan, catatan, siteId: null, pelaku: [a.dibuat_oleh] });
}

// ---------------------------------------------------------------- koreksi ritase
export interface KoreksiRitaseBaris {
  id: string; nomor: string; ritase_id: string; site_id: string; jenis: "BATAL" | "UBAH";
  tanggal: string | null; driver_karyawan_id: string | null; unit: string | null; jumlah_rit: number | null; jam_kerja: string | null; catatan: string | null;
  alasan: string; status: string; dibuat_oleh: string; dibuat_pada: string; diputus_pada: string | null; catatan_putusan: string | null;
  driver: string | null; nomor_karyawan: string | null; pembuat: string; pemutus: string | null; bolehPutus: boolean; alasanPutus?: string;
  /** Periode yang memuat tanggal tujuan (UBAH); kode periode tertutup yang menghalangi persetujuan. */
  periode_tujuan: string | null; terkunci: string | null;
}
export interface PeriodeRingkas { id: string; kode: string; status: "PERSIAPAN" | "DITUTUP" }
export interface RitaseDetail {
  id: string; tanggal: string; site_id: string; site: string; driver: string | null; nomor_karyawan: string | null; driver_karyawan_id: string | null;
  unit: string; jumlah_rit: number; jam_kerja: string | null; catatan: string | null; pencatat: string; dibuat_pada: string;
  status_ritase: "BERLAKU" | "DIBATALKAN" | "DIGANTI" | "KOREKSI_DIAJUKAN"; menggantikan_id: string | null; pengganti_id: string | null;
  koreksi: KoreksiRitaseBaris[]; bolehAjukan: boolean;
  /** null = tanpa batas; -1 = pengaturan tidak dikenali (koreksi ditolak). */
  batasHari: number | null; umurHari: number; lewatBatas: boolean;
  /** Periode yang memuat tanggal ritase (bila ada) dan kode periode tertutup yang menguncinya. */
  periode: PeriodeRingkas | null; terkunci: string | null;
}
export interface DriverPilihan { id: string; nama: string; nomor_karyawan: string | null; jabatan: string | null }
/** Satu ritase beserta riwayat koreksinya, asal (bila pengganti), dan penggantinya (bila diganti). */
export async function detailRitase(k: Ktx, id: string): Promise<RitaseDetail | null> {
  await wajibIzin(k, "insentif.lihat");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = (await k.db.query(
    `SELECT r.*, ${STATUS_RITASE} AS status_ritase, ${UMUR_HARI} AS umur_hari, s.nama AS site, kr.nama AS driver, kr.nomor_karyawan, p.nama_tampil AS pencatat,
            (SELECT id FROM ritase g WHERE g.menggantikan_id = r.id) AS pengganti_id,
            (SELECT json_build_object('id', ip.id, 'kode', ip.kode, 'status', ip.status) FROM insentif_periode ip WHERE r.tanggal BETWEEN ip.mulai AND ip.selesai) AS periode,
            periode_terkunci(r.tanggal) AS terkunci
     FROM ritase r JOIN site s ON s.id = r.site_id LEFT JOIN karyawan kr ON kr.id = r.driver_karyawan_id JOIN pengguna_nama p ON p.id = r.dibuat_oleh
     WHERE r.id = $1`, [id])).rows[0];
  if (!r) return null;                                    // RLS: ritase site lain tidak terbaca
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((x) => x.id);
  const c = cakupanSite(k.u, "insentif.lihat", await semuaLokasi(k.db), sites);
  if (c !== "SEMUA" && !c.includes(r.site_id)) return null;
  const koreksi = (await k.db.query(
    `SELECT x.*, d.nama AS driver, d.nomor_karyawan, p.nama_tampil AS pembuat, q.nama_tampil AS pemutus,
            (SELECT ip.kode FROM insentif_periode ip WHERE x.tanggal BETWEEN ip.mulai AND ip.selesai) AS periode_tujuan,
            CASE WHEN x.status = 'DIAJUKAN' THEN coalesce(periode_terkunci(ra.tanggal), periode_terkunci(x.tanggal)) END AS terkunci
     FROM koreksi_ritase x JOIN ritase ra ON ra.id = x.ritase_id
     LEFT JOIN karyawan d ON d.id = x.driver_karyawan_id JOIN pengguna_nama p ON p.id = x.dibuat_oleh LEFT JOIN pengguna_nama q ON q.id = x.diputus_oleh
     WHERE x.ritase_id = $1 ORDER BY x.dibuat_pada DESC`, [id])).rows.map((x): KoreksiRitaseBaris => {
    const cek = x.status === "DIAJUKAN" ? bolehMemutus(k.u, "KOREKSI_RITASE", x.site_id, [x.dibuat_oleh]) : { ok: false };
    return { ...x, bolehPutus: cek.ok, alasanPutus: "alasan" in cek ? cek.alasan : undefined };
  });
  const batasHari = await batasKoreksiRitase(k.db).catch(() => -1);   // -1 = pengaturan tidak dikenali
  const lewatBatas = batasHari === -1 || (batasHari !== null && Number(r.umur_hari) > batasHari);
  const bolehAjukan = r.status_ritase === "BERLAKU" && !lewatBatas && !r.terkunci && bolehDiSite(k.u, "ritase.buat", r.site_id, await petaGudangSite(k.db));
  return { ...r, koreksi, bolehAjukan, batasHari, umurHari: Number(r.umur_hari), lewatBatas } as RitaseDetail;
}

/**
 * Mengajukan koreksi satu ritase: BATAL (tidak berlaku lagi) atau UBAH (diganti nilai baru).
 * Hanya untuk ritase yang masih berlaku; site tidak bisa diubah. Berlaku setelah disetujui orang lain.
 */
export async function ajukanKoreksiRitase(k: Ktx, ritaseId: string, i: { jenis: "BATAL" | "UBAH"; alasan: string } & Partial<NilaiRitase>): Promise<string> {
  await wajibIzin(k, "ritase.buat");
  if (!["BATAL", "UBAH"].includes(i.jenis)) throw new Salah("Pilih jenis koreksi: batalkan atau ubah.");
  // Pengajuan bersamaan untuk ritase yang sama diproses bergiliran.
  await kunciPeriodeBersama(k.db);
  await k.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`koreksi-ritase:${ritaseId}`]);
  const r = (await k.db.query(`SELECT r.*, ${STATUS_RITASE} AS status_ritase, ${UMUR_HARI} AS umur_hari FROM ritase r WHERE r.id = $1`, [ritaseId])).rows[0];
  if (!r) throw new Salah("Ritase tidak ditemukan.");
  await wajibIzinSite(k, "ritase.buat", r.site_id);
  if (r.status_ritase === "KOREKSI_DIAJUKAN") throw new Salah("Ritase ini sudah punya koreksi yang menunggu persetujuan.");
  if (r.status_ritase !== "BERLAKU") throw new Salah("Ritase ini sudah dibatalkan atau diganti. Koreksi ritase penggantinya bila ada.");
  const batas = await batasKoreksiRitase(k.db);
  if (batas !== null && Number(r.umur_hari) > batas) {
    throw new Salah(`Batas pengajuan koreksi (${batas} hari sejak tanggal ritase) sudah lewat; ritase ini berumur ${Number(r.umur_hari)} hari.`);
  }
  const kunciAsli = (await k.db.query("SELECT periode_terkunci(tanggal) AS kode FROM ritase WHERE id = $1", [ritaseId])).rows[0].kode as string | null;
  if (kunciAsli) throw new Salah(`Periode insentif ${kunciAsli} sudah ditutup; ritase di dalamnya tidak bisa dikoreksi.`);
  const alasan = wajibTeks(i.alasan, "Alasan koreksi");
  let v: Awaited<ReturnType<typeof nilaiRitase>> | null = null;
  if (i.jenis === "UBAH") {
    v = await nilaiRitase(k, { tanggal: i.tanggal ?? "", driverKaryawanId: i.driverKaryawanId, unit: i.unit ?? "", jumlahRit: i.jumlahRit as number, jamKerja: i.jamKerja, catatan: i.catatan });
    const sama = v.tanggal === new Date(r.tanggal).toLocaleDateString("en-CA") && v.driver === r.driver_karyawan_id && v.unit === r.unit
      && v.rit === Number(r.jumlah_rit) && v.jam === (r.jam_kerja === null ? null : Number(r.jam_kerja)) && v.catatan === r.catatan;
    if (sama) throw new Salah("Tidak ada nilai yang berubah. Ubah minimal satu isian, atau ajukan pembatalan.");
    const kunciTujuan = await periodeTerkunci(k.db, v.tanggal);
    if (kunciTujuan) throw new Salah(`Tanggal baru masuk periode insentif ${kunciTujuan} yang sudah ditutup. Pilih tanggal lain.`);
  }
  const nomor = await nomorBaru(k.db, "KR");
  const x = await k.db.query(
    `INSERT INTO koreksi_ritase (nomor, ritase_id, site_id, jenis, tanggal, driver_karyawan_id, unit, jumlah_rit, jam_kerja, catatan, alasan, dibuat_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [nomor, ritaseId, r.site_id, i.jenis, v?.tanggal ?? null, v?.driver ?? null, v?.unit ?? null, v?.rit ?? null, v?.jam ?? null, v?.catatan ?? null, alasan, k.u.id]);
  const id = x.rows[0].id as string;
  await jejakAjukan(k, "KOREKSI_RITASE", id);
  await catat(k, "ritase.koreksi.ajukan", "ritase", ritaseId, { nomor, jenis: i.jenis, baru: v, batasHari: batas, umurHari: Number(r.umur_hari) }, {
    tanggal: r.tanggal, driver: r.driver_karyawan_id, unit: r.unit, rit: r.jumlah_rit, jam: r.jam_kerja, catatan: r.catatan }, alasan);
  return id;
}

/** Memutus koreksi ritase. Bila "ubah" disetujui, ritase pengganti dicatat atas nama penyetuju. */
export async function putusKoreksiRitase(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null): Promise<string> {
  // Tanpa penugasan sama sekali: tolak (dan catat) sebelum membaca, karena RLS bisa menyembunyikan barisnya.
  if (k.u.peran !== "ADMIN" && !k.u.penugasan.some((p) => p.jenis === "KOREKSI_RITASE")) {
    throw new AksesDitolak("Anda belum ditugaskan untuk menyetujui dokumen jenis ini.", "putus.KOREKSI_RITASE");
  }
  // Tanpa FOR UPDATE: RLS melarang pembuat meng-UPDATE (sehingga barisnya "hilang" bagi FOR UPDATE).
  // Isi koreksi terkunci trigger, dan putuskan() memakai UPDATE ... WHERE status = 'DIAJUKAN' yang atomik.
  const x = (await k.db.query("SELECT * FROM koreksi_ritase WHERE id = $1", [id])).rows[0];
  if (!x) throw new Salah("Koreksi ritase tidak ditemukan.");
  const cek = bolehMemutus(k.u, "KOREKSI_RITASE", x.site_id, [x.dibuat_oleh]);   // wewenang dulu, baru syarat isi
  if (!cek.ok) throw new AksesDitolak(cek.alasan, "putus.KOREKSI_RITASE");
  if (keputusan === "SETUJUI") {
    await kunciPeriodeBersama(k.db);
    const kode = (await k.db.query("SELECT coalesce(periode_terkunci((SELECT tanggal FROM ritase WHERE id = $1)), periode_terkunci($2::date)) AS kode",
      [x.ritase_id, x.tanggal])).rows[0].kode;
    if (kode) throw new Salah(`Periode insentif ${kode} sudah ditutup; koreksi ini hanya bisa ditolak.`);
  }
  await putuskan(k, { jenis: "KOREKSI_RITASE", tabel: "koreksi_ritase", id, keputusan, catatan, siteId: x.site_id, pelaku: [x.dibuat_oleh] });
  if (keputusan === "SETUJUI" && x.jenis === "UBAH") {
    const g = await k.db.query(
      `INSERT INTO ritase (tanggal, site_id, driver_karyawan_id, unit, jumlah_rit, jam_kerja, catatan, dibuat_oleh, menggantikan_id, koreksi_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [x.tanggal, x.site_id, x.driver_karyawan_id, x.unit, x.jumlah_rit, x.jam_kerja, x.catatan, k.u.id, x.ritase_id, id]);
    await catat(k, "ritase.koreksi.terapkan", "ritase", g.rows[0].id, { menggantikan: x.ritase_id, koreksi: x.nomor });
  }
  return x.ritase_id as string;
}


// ---------------------------------------------------------------- penutupan periode
export interface PenutupanBaris {
  id: string; nomor: string; alasan: string; status: string; dibuat_oleh: string; dibuat_pada: string; diputus_pada: string | null;
  catatan_putusan: string | null; pembuat: string; pemutus: string | null; bolehPutus: boolean; alasanPutus?: string;
}
export interface KoreksiMenungguBaris { id: string; nomor: string; ritase_id: string; jenis: string; tanggal_asli: string; tanggal: string | null; site: string; unit: string }
export interface PeriodeDetail {
  id: string; kode: string; mulai: string; selesai: string; status: "PERSIAPAN" | "DITUTUP"; ditutup_pada: string | null; penutup: string | null; pembuat: string | null;
  ritaseBerlaku: number; totalRit: number; koreksiMenunggu: number; koreksiTerlihat: KoreksiMenungguBaris[];
  penutupan: PenutupanBaris[]; bolehAjukanTutup: boolean; alasanTidakBisaTutup: string | null;
  kaitan: { mode: "TIDAK_DIKAITKAN" | "KUNCI"; dikenali: boolean };
}

/** Satu periode: ringkasan ritase (sesuai cakupan site), koreksi menunggu, dan riwayat penutupan. */
export async function detailPeriode(k: Ktx, id: string): Promise<PeriodeDetail | null> {
  await wajibIzin(k, "insentif.lihat");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const p = (await k.db.query(
    `SELECT ip.*, koreksi_menunggu_periode(ip.id) AS koreksi_menunggu, a.nama_tampil AS penutup, b.nama_tampil AS pembuat
     FROM insentif_periode ip LEFT JOIN pengguna_nama a ON a.id = ip.ditutup_oleh LEFT JOIN pengguna_nama b ON b.id = ip.dibuat_oleh WHERE ip.id = $1`, [id])).rows[0];
  if (!p) return null;
  const sites = (await k.db.query("SELECT id FROM site")).rows.map((x) => x.id);
  const c = cakupanSite(k.u, "insentif.lihat", await semuaLokasi(k.db), sites);
  const lingkup = c === "SEMUA" ? null : c;
  const rit = (await k.db.query(
    `SELECT count(*)::int AS n, coalesce(sum(r.jumlah_rit), 0)::int AS rit FROM ritase r
     WHERE r.tanggal BETWEEN $1 AND $2 AND ($3::uuid[] IS NULL OR r.site_id = ANY($3))
       AND NOT EXISTS (SELECT 1 FROM koreksi_ritase x WHERE x.ritase_id = r.id AND x.status = 'DISETUJUI')`, [p.mulai, p.selesai, lingkup])).rows[0];
  const koreksiTerlihat = (await k.db.query(
    `SELECT x.id, x.nomor, x.ritase_id, x.jenis, r.tanggal AS tanggal_asli, x.tanggal, s.nama AS site, r.unit FROM koreksi_ritase x
     JOIN ritase r ON r.id = x.ritase_id JOIN site s ON s.id = x.site_id
     WHERE x.status = 'DIAJUKAN' AND (r.tanggal BETWEEN $1 AND $2 OR x.tanggal BETWEEN $1 AND $2) AND ($3::uuid[] IS NULL OR x.site_id = ANY($3))
     ORDER BY x.dibuat_pada`, [p.mulai, p.selesai, lingkup])).rows as KoreksiMenungguBaris[];
  const penutupan = (await k.db.query(
    `SELECT t.*, a.nama_tampil AS pembuat, b.nama_tampil AS pemutus FROM penutupan_periode t JOIN pengguna_nama a ON a.id = t.dibuat_oleh
     LEFT JOIN pengguna_nama b ON b.id = t.diputus_oleh WHERE t.periode_id = $1 ORDER BY t.dibuat_pada DESC`, [id])).rows.map((t): PenutupanBaris => {
    const cek = t.status === "DIAJUKAN" ? bolehMemutus(k.u, "TUTUP_PERIODE", null, [t.dibuat_oleh]) : { ok: false };
    return { ...t, bolehPutus: cek.ok, alasanPutus: "alasan" in cek ? cek.alasan : undefined };
  });
  const tglIso = (d: string | Date) => new Date(d).toLocaleDateString("en-CA");
  const alasanTidakBisaTutup = p.status === "DITUTUP" ? "Periode sudah ditutup."
    : penutupan.some((t) => t.status === "DIAJUKAN") ? "Penutupan periode ini sedang menunggu keputusan."
    : tglIso(p.selesai) >= HARI_INI_WIB() ? "Periode belum berakhir. Penutupan bisa diajukan mulai sehari setelah tanggal selesai."
    : null;
  return {
    ...p, ritaseBerlaku: rit.n, totalRit: rit.rit, koreksiMenunggu: Number(p.koreksi_menunggu), koreksiTerlihat, penutupan,
    bolehAjukanTutup: punya(k.u, "konfigurasi.kelola") && !alasanTidakBisaTutup, alasanTidakBisaTutup, kaitan: await kaitanPeriode(k.db),
  } as PeriodeDetail;
}

/** Mengajukan penutupan periode yang sudah berakhir. Berlaku setelah disetujui orang lain. */
export async function ajukanTutupPeriode(k: Ktx, periodeId: string, alasanMentah: string): Promise<string> {
  await wajibIzin(k, "konfigurasi.kelola");
  await k.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tutup-periode:${periodeId}`]);
  const p = (await k.db.query("SELECT * FROM insentif_periode WHERE id = $1", [periodeId])).rows[0];
  if (!p) throw new Salah("Periode tidak ditemukan.");
  if (p.status !== "PERSIAPAN") throw new Salah("Periode ini sudah ditutup.");
  if (new Date(p.selesai).toLocaleDateString("en-CA") >= HARI_INI_WIB()) {
    throw new Salah("Periode belum berakhir. Penutupan bisa diajukan mulai sehari setelah tanggal selesai.");
  }
  const ada = await k.db.query("SELECT nomor FROM penutupan_periode WHERE periode_id = $1 AND status = 'DIAJUKAN'", [periodeId]);
  if (ada.rowCount) throw new Salah(`Penutupan periode ini sudah diajukan (${ada.rows[0].nomor}) dan menunggu keputusan.`);
  const alasan = wajibTeks(alasanMentah, "Alasan penutupan");
  const nomor = await nomorBaru(k.db, "TP");
  const id = (await k.db.query("INSERT INTO penutupan_periode (nomor, periode_id, alasan, dibuat_oleh) VALUES ($1,$2,$3,$4) RETURNING id",
    [nomor, periodeId, alasan, k.u.id])).rows[0].id as string;
  await jejakAjukan(k, "TUTUP_PERIODE", id);
  await catat(k, "insentif.periode.ajukan_tutup", "insentif_periode", periodeId, { nomor, kode: p.kode }, null, alasan);
  return id;
}

/** Memutus penutupan periode. Disetujui = periode DITUTUP; ditolak bila masih ada koreksi ritase yang menunggu. */
export async function putusTutupPeriode(k: Ktx, id: string, keputusan: Keputusan, catatan: string | null): Promise<string> {
  if (k.u.peran !== "ADMIN" && !k.u.penugasan.some((p) => p.jenis === "TUTUP_PERIODE")) {
    throw new AksesDitolak("Anda belum ditugaskan untuk menyetujui dokumen jenis ini.", "putus.TUTUP_PERIODE");
  }
  const t = (await k.db.query("SELECT * FROM penutupan_periode WHERE id = $1", [id])).rows[0];
  if (!t) throw new Salah("Pengajuan penutupan periode tidak ditemukan.");
  const cek = bolehMemutus(k.u, "TUTUP_PERIODE", null, [t.dibuat_oleh]);     // wewenang dulu, baru syarat isi
  if (!cek.ok) throw new AksesDitolak(cek.alasan, "putus.TUTUP_PERIODE");
  if (keputusan === "SETUJUI") {
    await kunciPeriodeEksklusif(k.db);
    const n = Number((await k.db.query("SELECT koreksi_menunggu_periode($1) AS n", [t.periode_id])).rows[0].n);
    if (n > 0) throw new Salah(`Masih ada ${n} koreksi ritase yang menunggu keputusan pada periode ini. Putuskan dulu, lalu setujui penutupan.`);
  }
  await putuskan(k, { jenis: "TUTUP_PERIODE", tabel: "penutupan_periode", id, keputusan, catatan, siteId: null, pelaku: [t.dibuat_oleh] });
  if (keputusan === "SETUJUI") {
    const u = await k.db.query(
      "UPDATE insentif_periode SET status = 'DITUTUP', ditutup_oleh = $2, ditutup_pada = now(), penutupan_id = $3 WHERE id = $1 AND status = 'PERSIAPAN' RETURNING kode",
      [t.periode_id, k.u.id, id]);
    if (!u.rowCount) throw new Salah("Periode ini sudah ditutup.");
    await catat(k, "insentif.periode.tutup", "insentif_periode", t.periode_id, { status: "DITUTUP", penutupan: t.nomor }, { status: "PERSIAPAN" });
  }
  return t.periode_id as string;
}
