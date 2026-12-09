import { createHash } from "node:crypto";
import { audit } from "../audit";
import { Salah } from "../galat";
import { nomorBaru } from "../nomor";
import { BerkasTolak, bacaBerkas, kenaliFormat, type FormatBerkas } from "../impor/berkas";
import { JENIS_IMPOR, barisKosong, jenisSah, kunciUnik, periksaIsi, petakanJudul, type DataBaris, type JenisImpor } from "../impor/jenis";
import { catat, wajibIzin, type Ktx } from "./konteks";
import { simpanBarang, simpanGudang, simpanKategori, simpanSatuan, simpanSite, simpanVendor } from "./master";

/*
 * Impor data induk lewat staging & karantina.
 * 1. Unggah: berkas asli + baris mentah disimpan di impor_batch/impor_baris. Tabel operasional TIDAK disentuh.
 * 2. Validasi: judul kolom (tolak berkas), isi per baris, ganda di berkas, ganda/ referensi di database.
 *    Baris bermasalah = KARANTINA dan tidak pernah diterapkan.
 * 3. Konfirmasi Admin: baris VALID diperiksa ulang lalu diterapkan lewat layanan Data Induk yang sama dengan
 *    formulir (validasi, kode otomatis, audit per data). Semua-atau-tidak-sama-sekali: satu baris gagal →
 *    seluruh penerapan dibatalkan (rollback), batch ditandai GAGAL. Batch hanya bisa diproses sekali.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAKS_KESALAHAN = 10;
export const PER_HALAMAN_IMPOR = 50;
export const STATUS_BATCH = { TERVALIDASI: "Menunggu konfirmasi", DIIMPOR: "Sudah diimpor", GAGAL: "Gagal, tidak ada yang disimpan", DIBATALKAN: "Dibatalkan" } as const;

function idSah(id: string) { if (!UUID.test(id)) throw new Salah("Batch impor tidak ditemukan."); }
const namaAman = (n: string) => (n.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001F\u007F"]/g, "").trim().slice(0, 200);
const hariIni = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

export type HasilUnggah = { ok: true; id: string; nomor: string } | { ok: false; pesan: string };

/** Mengunggah berkas ke staging. Penolakan tingkat berkas tetap dicatat di audit (tidak di-rollback). */
export async function unggahImpor(k: Ktx, i: { jenis: string; namaFile: string; isi: Buffer }): Promise<HasilUnggah> {
  await wajibIzin(k, "impor");
  if (!jenisSah(i.jenis)) throw new Salah("Pilih jenis data yang akan diimpor.");
  const jenis = i.jenis, namaFile = namaAman(i.namaFile || "");
  if (!namaFile) throw new Salah("Pilih berkas yang akan diunggah.");
  const sha256 = createHash("sha256").update(i.isi).digest("hex");
  const info = { jenis, namaFile, ukuran: i.isi.length, sha256 };
  const tolak = async (pesan: string): Promise<HasilUnggah> => {
    await audit(k.db, k.meta, { penggunaId: k.u.id, loginId: k.u.loginId, aksi: "impor.tolak", entitas: "impor_batch", hasil: "DITOLAK", sesudah: info, alasan: pesan });
    return { ok: false, pesan };
  };

  let format: FormatBerkas, lembar;
  try { format = kenaliFormat(namaFile, i.isi); lembar = bacaBerkas(format, i.isi); }
  catch (e) { if (e instanceof BerkasTolak) return tolak(e.message); throw e; }

  const semua = lembar.baris.filter((b) => !barisKosong(b));
  if (!semua.length) return tolak("Berkas tidak berisi data.");
  const [judul, ...isi] = semua;
  if (judul.nomor !== 1) return tolak(`Judul kolom harus di baris 1 (ditemukan di baris ${judul.nomor}). Gunakan templat yang disediakan.`);
  const peta = petakanJudul(jenis, judul.sel);
  if (peta.galat.length) return tolak(peta.galat.join(" "));
  if (!isi.length) return tolak("Tidak ada baris data di bawah judul kolom.");

  const sama = (await k.db.query("SELECT nomor, status FROM impor_batch WHERE jenis = $1 AND sha256 = $2 AND status IN ('TERVALIDASI','DIIMPOR') LIMIT 1", [jenis, sha256])).rows[0];
  if (sama) return tolak(`Berkas yang sama persis sudah diunggah sebagai ${sama.nomor} (${STATUS_BATCH[sama.status as keyof typeof STATUS_BATCH].toLowerCase()}). Buka batch itu, atau batalkan dulu bila ingin mengunggah ulang.`);

  const baris = isi.map((b) => ({ nomor: b.nomor, ...periksaIsi(jenis, peta.indeks, b) }));
  tandaiGanda(jenis, baris);
  const galatDb = await periksaDb(k, jenis, baris.filter((b) => !b.kesalahan.length));
  for (const b of baris) b.kesalahan.push(...(galatDb.get(b.nomor) ?? []));

  const valid = baris.filter((b) => !b.kesalahan.length).length;
  const nomor = await nomorBaru(k.db, "IMP", hariIni());
  const r = await k.db.query(
    `INSERT INTO impor_batch (nomor, jenis, nama_file, format, ukuran, sha256, file_asli, lembar, jumlah_baris, jumlah_valid, jumlah_karantina, diunggah_oleh)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [nomor, jenis, namaFile, format, i.isi.length, sha256, i.isi, lembar.lembar, baris.length, valid, baris.length - valid, k.u.id]);
  const id = r.rows[0].id as string;
  for (let a = 0; a < baris.length; a += 1000) {
    const potong = baris.slice(a, a + 1000).map((b) => {
      const e = b.kesalahan.length > MAKS_KESALAHAN ? [...b.kesalahan.slice(0, MAKS_KESALAHAN), `…dan ${b.kesalahan.length - MAKS_KESALAHAN} kesalahan lain`] : b.kesalahan;
      return { n: b.nomor, m: b.mentah, d: e.length ? null : b.data, s: e.length ? "KARANTINA" : "VALID", e };
    });
    await k.db.query(
      `INSERT INTO impor_baris (batch_id, nomor_baris, mentah, data, status, kesalahan)
       SELECT $1, x.n, x.m, x.d, x.s, x.e FROM jsonb_to_recordset($2::jsonb) AS x(n int, m jsonb, d jsonb, s text, e text[])`, [id, JSON.stringify(potong)]);
  }
  await catat(k, "impor.unggah", "impor_batch", id, { ...info, nomor, format, lembar: lembar.lembar, jumlahBaris: baris.length, valid, karantina: baris.length - valid });
  return { ok: true, id, nomor };
}

type BarisPeriksa = { nomor: number; data: DataBaris; kesalahan: string[] };

function tandaiGanda(jenis: JenisImpor, baris: BarisPeriksa[]) {
  const grup = new Map<string, number[]>();
  for (const b of baris) {
    const kunci = kunciUnik(jenis, b.data);
    if (kunci) grup.set(kunci, [...(grup.get(kunci) ?? []), b.nomor]);
  }
  for (const b of baris) {
    const kunci = kunciUnik(jenis, b.data);
    const lain = kunci ? grup.get(kunci)!.filter((n) => n !== b.nomor) : [];
    if (lain.length) b.kesalahan.push(`Ganda dengan baris ${lain.join(", ")} di berkas ini (${jenis === "barang" ? (b.data.part_number ? "part number + merk" : "nama") : JENIS_IMPOR[jenis].kolom[jenis === "gudang" ? 1 : 0].kunci} sama). Tidak ada yang digabung otomatis.`);
  }
}

/** Pemeriksaan terhadap database: data sudah ada (ganda) & referensi master. Dipakai saat unggah dan diulang saat konfirmasi. */
async function periksaDb(k: Ktx, jenis: JenisImpor, baris: BarisPeriksa[]): Promise<Map<number, string[]>> {
  const galat = new Map<number, string[]>();
  const tambah = (n: number, e: string) => galat.set(n, [...(galat.get(n) ?? []), e]);
  const s = (b: BarisPeriksa, x: string) => (typeof b.data[x] === "string" ? (b.data[x] as string) : "");
  if (!baris.length) return galat;
  const ambil = async (sql: string, nilai: string[]) => (await k.db.query(sql, [[...new Set(nilai)]])).rows;

  if (jenis === "satuan" || jenis === "site" || jenis === "gudang") {
    const ada = new Map((await ambil(`SELECT upper(kode) AS k, nama FROM ${jenis} WHERE upper(kode) = ANY($1)`, baris.map((b) => s(b, "kode")))).map((r) => [r.k, r.nama]));
    for (const b of baris) if (ada.has(s(b, "kode"))) tambah(b.nomor, `kode ${s(b, "kode")} sudah terdaftar ("${ada.get(s(b, "kode"))}"). Data yang ada tidak ditimpa.`);
  }
  if (jenis === "kategori" || jenis === "vendor") {
    const ada = new Map((await ambil(`SELECT lower(nama) AS n, ${jenis === "vendor" ? "kode" : "nama"} AS r FROM ${jenis} WHERE lower(nama) = ANY($1)`, baris.map((b) => s(b, "nama").toLowerCase()))).map((r) => [r.n, r.r]));
    for (const b of baris) if (ada.has(s(b, "nama").toLowerCase())) tambah(b.nomor, `nama "${s(b, "nama")}" sudah terdaftar${jenis === "vendor" ? ` (${ada.get(s(b, "nama").toLowerCase())})` : ""}. Data yang ada tidak ditimpa.`);
  }
  if (jenis === "gudang") {
    const site = new Map((await ambil("SELECT upper(kode) AS k, aktif FROM site WHERE upper(kode) = ANY($1)", baris.map((b) => s(b, "kode_site")))).map((r) => [r.k, r.aktif]));
    for (const b of baris) {
      const a = site.get(s(b, "kode_site"));
      if (a === undefined) tambah(b.nomor, `kode_site ${s(b, "kode_site")} tidak ditemukan. Impor/tambahkan site-nya dulu.`);
      else if (!a) tambah(b.nomor, `site ${s(b, "kode_site")} nonaktif.`);
    }
  }
  if (jenis === "barang") {
    const sat = new Map((await ambil("SELECT upper(kode) AS k, aktif FROM satuan WHERE upper(kode) = ANY($1)", baris.map((b) => s(b, "satuan")))).map((r) => [r.k, r.aktif]));
    const kat = new Map((await ambil("SELECT lower(nama) AS n, aktif FROM kategori WHERE lower(nama) = ANY($1)", baris.map((b) => s(b, "kategori").toLowerCase()).filter(Boolean))).map((r) => [r.n, r.aktif]));
    const pn = await ambil("SELECT kode, nama, lower(part_number) AS pn, lower(coalesce(merk,'')) AS merk FROM barang WHERE lower(part_number) = ANY($1)", baris.map((b) => s(b, "part_number").toLowerCase()).filter(Boolean));
    const nm = new Map((await ambil("SELECT lower(regexp_replace(btrim(nama), '\\s+', ' ', 'g')) AS n, min(kode) AS kode FROM barang WHERE lower(regexp_replace(btrim(nama), '\\s+', ' ', 'g')) = ANY($1) GROUP BY 1",
      baris.filter((b) => !s(b, "part_number")).map((b) => s(b, "nama").toLowerCase()))).map((r) => [r.n, r.kode]));
    for (const b of baris) {
      const a = sat.get(s(b, "satuan"));
      if (a === undefined) tambah(b.nomor, `satuan ${s(b, "satuan")} tidak ditemukan. Impor/tambahkan satuannya dulu.`);
      else if (!a) tambah(b.nomor, `satuan ${s(b, "satuan")} nonaktif.`);
      if (s(b, "kategori")) {
        const ka = kat.get(s(b, "kategori").toLowerCase());
        if (ka === undefined) tambah(b.nomor, `kategori "${s(b, "kategori")}" tidak ditemukan. Impor/tambahkan kategorinya dulu.`);
        else if (!ka) tambah(b.nomor, `kategori "${s(b, "kategori")}" nonaktif.`);
      }
      if (s(b, "part_number")) {
        const x = pn.find((r) => r.pn === s(b, "part_number").toLowerCase() && r.merk === s(b, "merk").toLowerCase());
        if (x) tambah(b.nomor, `part number ${s(b, "part_number")}${s(b, "merk") ? ` merk ${s(b, "merk")}` : ""} sudah terdaftar sebagai ${x.kode} "${x.nama}". Tidak digabung otomatis.`);
      } else if (nm.has(s(b, "nama").toLowerCase())) {
        tambah(b.nomor, `barang bernama sama sudah ada (${nm.get(s(b, "nama").toLowerCase())}) dan baris ini tanpa part number pembeda. Tidak digabung otomatis; tambahkan lewat Data Induk bila memang barang berbeda.`);
      }
    }
  }
  return galat;
}

// ------------------------------------------------------------------ baca
export async function daftarBatch(k: Ktx, f: { status?: string; jenis?: string; hal?: number } = {}) {
  await wajibIzin(k, "impor");
  const status = f.status && f.status in STATUS_BATCH ? f.status : null, jenis = jenisSah(f.jenis) ? f.jenis : null;
  const hal = Math.max(1, Math.min(10_000, Math.floor(Number(f.hal) || 1)));
  const r = await k.db.query(
    `SELECT b.id, b.nomor, b.jenis, b.nama_file, b.format, b.ukuran, b.status, b.jumlah_baris, b.jumlah_valid, b.jumlah_karantina, b.jumlah_berhasil, b.jumlah_gagal,
            b.diunggah_pada, p.nama_tampil AS pengunggah
     FROM impor_batch b JOIN pengguna_nama p ON p.id = b.diunggah_oleh
     WHERE ($1::text IS NULL OR b.status = $1) AND ($2::text IS NULL OR b.jenis = $2)
     ORDER BY b.diunggah_pada DESC LIMIT ${PER_HALAMAN_IMPOR + 1} OFFSET ${(hal - 1) * PER_HALAMAN_IMPOR}`, [status, jenis]);
  return { baris: r.rows.slice(0, PER_HALAMAN_IMPOR), adaBerikutnya: r.rows.length > PER_HALAMAN_IMPOR, hal };
}

export async function detailBatch(k: Ktx, id: string) {
  await wajibIzin(k, "impor");
  idSah(id);
  const r = await k.db.query(
    `SELECT b.id, b.nomor, b.jenis, b.nama_file, b.format, b.ukuran, b.sha256, b.lembar, b.status, b.jumlah_baris, b.jumlah_valid, b.jumlah_karantina,
            b.jumlah_berhasil, b.jumlah_gagal, b.catatan_hasil, b.diunggah_pada, b.diproses_pada, pu.nama_tampil AS pengunggah, pp.nama_tampil AS pemroses
     FROM impor_batch b JOIN pengguna_nama pu ON pu.id = b.diunggah_oleh LEFT JOIN pengguna_nama pp ON pp.id = b.diproses_oleh WHERE b.id = $1`, [id]);
  return r.rows[0] ?? null;
}

export const TAB_BARIS = { pratinjau: "VALID", karantina: "KARANTINA", berhasil: "BERHASIL", gagal: "GAGAL" } as const;
export async function barisBatch(k: Ktx, id: string, tab: keyof typeof TAB_BARIS, hal = 1) {
  await wajibIzin(k, "impor");
  idSah(id);
  const h = Math.max(1, Math.min(10_000, Math.floor(Number(hal) || 1)));
  const r = await k.db.query(
    `SELECT nomor_baris, mentah, data, status, kesalahan, hasil_id, hasil_ref FROM impor_baris WHERE batch_id = $1 AND status = $2
     ORDER BY nomor_baris LIMIT ${PER_HALAMAN_IMPOR + 1} OFFSET ${(h - 1) * PER_HALAMAN_IMPOR}`, [id, TAB_BARIS[tab]]);
  return { baris: r.rows.slice(0, PER_HALAMAN_IMPOR), adaBerikutnya: r.rows.length > PER_HALAMAN_IMPOR, hal: h };
}

// ------------------------------------------------------------------ konfirmasi
export interface HasilImpor { status: "DIIMPOR" | "GAGAL"; berhasil: number; gagal: number; karantina: number }

export async function konfirmasiImpor(k: Ktx, id: string, i: { yakin: boolean }): Promise<HasilImpor> {
  await wajibIzin(k, "impor");
  idSah(id);
  const b = (await k.db.query("SELECT id, nomor, jenis, status, jumlah_valid, jumlah_karantina FROM impor_batch WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!b) throw new Salah("Batch impor tidak ditemukan.");
  if (b.status !== "TERVALIDASI") throw new Salah(`Batch ${b.nomor} sudah berstatus "${STATUS_BATCH[b.status as keyof typeof STATUS_BATCH]}". Satu batch hanya bisa diproses sekali.`);
  if (!i.yakin) throw new Salah("Centang konfirmasi bahwa Anda sudah memeriksa pratinjau.");
  if (b.jumlah_valid < 1) throw new Salah("Tidak ada baris valid untuk diimpor. Semua baris ada di karantina.");
  const jenis = b.jenis as JenisImpor;
  const rows = (await k.db.query("SELECT id, nomor_baris, data FROM impor_baris WHERE batch_id = $1 AND status = 'VALID' ORDER BY nomor_baris", [id])).rows;

  // Data induk bisa berubah sejak unggah: periksa ulang dengan aturan yang sama.
  const ulang = await periksaDb(k, jenis, rows.map((r) => ({ nomor: r.nomor_baris, data: r.data, kesalahan: [] })));
  const gagal = new Map<number, string[]>(ulang);
  await k.db.query("SAVEPOINT impor_terap");
  if (!gagal.size) {
    for (const r of rows) {
      try {
        const hasil = await terapkan(k, jenis, r.data);
        await k.db.query("UPDATE impor_baris SET status = 'BERHASIL', hasil_id = $2, hasil_ref = $3 WHERE id = $1", [r.id, hasil.id, hasil.ref]);
      } catch (e) {
        const pg = e as { code?: string };
        if (!(e instanceof Salah) && !pg.code?.startsWith("23")) throw e; // galat sistem → seluruh transaksi dibatalkan
        gagal.set(r.nomor_baris, [e instanceof Salah ? e.message : "Data bentrok dengan data yang sudah ada (kode/nama ganda)."]);
        break;
      }
    }
  }
  const karantina = b.jumlah_karantina as number;
  if (gagal.size) {
    // Semua-atau-tidak-sama-sekali: batalkan semua data induk (dan audit per data) yang sempat dibuat.
    await k.db.query("ROLLBACK TO SAVEPOINT impor_terap");
    for (const [n, e] of gagal) await k.db.query("UPDATE impor_baris SET status = 'GAGAL', kesalahan = $3 WHERE batch_id = $1 AND nomor_baris = $2", [id, n, e]);
    const catatan = `Tidak ada data yang disimpan: ${gagal.size} baris tidak lolos saat diterapkan (data induk berubah sejak diunggah). Perbaiki berkas lalu unggah ulang.`;
    await k.db.query("UPDATE impor_batch SET status = 'GAGAL', jumlah_berhasil = 0, jumlah_gagal = $2, catatan_hasil = $3, diproses_oleh = $4, diproses_pada = now() WHERE id = $1", [id, gagal.size, catatan, k.u.id]);
    await audit(k.db, k.meta, { penggunaId: k.u.id, loginId: k.u.loginId, aksi: "impor.gagal", entitas: "impor_batch", entitasId: id, hasil: "GAGAL",
      sesudah: { nomor: b.nomor, jenis, berhasil: 0, gagal: gagal.size, karantina, barisGagal: [...gagal.keys()].slice(0, 50) }, alasan: catatan });
    return { status: "GAGAL", berhasil: 0, gagal: gagal.size, karantina };
  }
  await k.db.query("RELEASE SAVEPOINT impor_terap");
  await k.db.query("UPDATE impor_batch SET status = 'DIIMPOR', jumlah_berhasil = $2, jumlah_gagal = 0, diproses_oleh = $3, diproses_pada = now() WHERE id = $1", [id, rows.length, k.u.id]);
  await catat(k, "impor.selesai", "impor_batch", id, { nomor: b.nomor, jenis, berhasil: rows.length, gagal: 0, karantina });
  return { status: "DIIMPOR", berhasil: rows.length, gagal: 0, karantina };
}

async function terapkan(k: Ktx, jenis: JenisImpor, d: DataBaris): Promise<{ id: string; ref: string }> {
  const t = (x: string) => (d[x] === null || d[x] === undefined ? null : String(d[x]));
  const n = (x: string) => (typeof d[x] === "number" ? (d[x] as number) : null);
  const kode = async (tabel: string, id: string) => (await k.db.query(`SELECT kode FROM ${tabel} WHERE id = $1`, [id])).rows[0].kode as string;
  switch (jenis) {
    case "satuan": { const id = await simpanSatuan(k, null, { kode: t("kode")!, nama: t("nama")! }); return { id, ref: t("kode")! }; }
    case "site": { const id = await simpanSite(k, null, { kode: t("kode")!, nama: t("nama")! }); return { id, ref: t("kode")! }; }
    case "kategori": { const id = await simpanKategori(k, null, { nama: t("nama")! }); return { id, ref: t("nama")! }; }
    case "gudang": {
      const site = (await k.db.query("SELECT id FROM site WHERE upper(kode) = $1", [t("kode_site")])).rows[0];
      if (!site) throw new Salah(`kode_site ${t("kode_site")} tidak ditemukan.`);
      const id = await simpanGudang(k, null, { siteId: site.id, kode: t("kode")!, nama: t("nama")! });
      return { id, ref: t("kode")! };
    }
    case "barang": {
      const sat = (await k.db.query("SELECT id FROM satuan WHERE upper(kode) = $1", [t("satuan")])).rows[0];
      if (!sat) throw new Salah(`satuan ${t("satuan")} tidak ditemukan.`);
      const kat = t("kategori") ? (await k.db.query("SELECT id FROM kategori WHERE lower(nama) = lower($1) AND aktif", [t("kategori")])).rows[0] : null;
      if (t("kategori") && !kat) throw new Salah(`kategori "${t("kategori")}" tidak ditemukan atau nonaktif.`);
      const id = await simpanBarang(k, null, {
        nama: t("nama")!, satuanId: sat.id, kategoriId: kat?.id ?? null, partNumber: t("part_number"), merk: t("merk"), posisiRak: t("posisi_rak"),
        batasMin: n("batas_min"), batasRop: n("batas_rop"), batasMax: n("batas_max"),
      });
      return { id, ref: await kode("barang", id) };
    }
    case "vendor": {
      const id = await simpanVendor(k, null, { nama: t("nama")!, kontak: t("kontak"), telepon: t("telepon"), email: t("email"), alamat: t("alamat"), catatan: t("catatan") });
      return { id, ref: await kode("vendor", id) };
    }
  }
}

export async function batalkanBatch(k: Ktx, id: string, alasan: string): Promise<void> {
  await wajibIzin(k, "impor");
  idSah(id);
  const a = (alasan ?? "").trim();
  if (a.length < 5) throw new Salah("Tulis alasan pembatalan (minimal 5 karakter).");
  if (a.length > 500) throw new Salah("Alasan terlalu panjang (maks 500 karakter).");
  const b = (await k.db.query("SELECT nomor, status FROM impor_batch WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!b) throw new Salah("Batch impor tidak ditemukan.");
  if (b.status !== "TERVALIDASI") throw new Salah(`Batch ${b.nomor} sudah berstatus "${STATUS_BATCH[b.status as keyof typeof STATUS_BATCH]}" dan tidak bisa dibatalkan.`);
  await k.db.query("UPDATE impor_batch SET status = 'DIBATALKAN', catatan_hasil = $2, diproses_oleh = $3, diproses_pada = now() WHERE id = $1", [id, `Dibatalkan: ${a}`, k.u.id]);
  await catat(k, "impor.batal", "impor_batch", id, { nomor: b.nomor, status: "DIBATALKAN" }, { status: b.status }, a);
}

// ------------------------------------------------------------------ unduhan
/** Laporan kesalahan (baris karantina & gagal). Isinya dari berkas pengguna sendiri; tetap dinetralkan dari rumus oleh penulis CSV. */
export async function laporanKesalahan(k: Ktx, id: string) {
  const b = await detailBatch(k, id);
  if (!b) throw new Salah("Batch impor tidak ditemukan.");
  const rows = (await k.db.query("SELECT nomor_baris, status, mentah, kesalahan FROM impor_baris WHERE batch_id = $1 AND status IN ('KARANTINA','GAGAL') ORDER BY nomor_baris", [id])).rows;
  const kolomData = JENIS_IMPOR[b.jenis as JenisImpor].kolom.map((c) => c.kunci);
  await catat(k, "impor.unduh_kesalahan", "impor_batch", id, { nomor: b.nomor, jumlahBaris: rows.length });
  return {
    nama: `${b.nomor}-kesalahan.csv`,
    kolom: [{ kunci: "baris", judul: "Baris di berkas", jenis: "angka" as const }, { kunci: "status", judul: "Status" }, { kunci: "kesalahan", judul: "Kesalahan" },
      ...kolomData.map((c) => ({ kunci: `d_${c}`, judul: c }))],
    baris: rows.map((r) => ({ baris: r.nomor_baris, status: r.status === "GAGAL" ? "Gagal diterapkan" : "Karantina", kesalahan: (r.kesalahan as string[]).join(" | "),
      ...Object.fromEntries(kolomData.map((c) => [`d_${c}`, r.mentah[c] ?? ""])) })),
  };
}

export async function berkasAsli(k: Ktx, id: string) {
  await wajibIzin(k, "impor");
  idSah(id);
  const b = (await k.db.query("SELECT nomor, nama_file, format, file_asli, sha256 FROM impor_batch WHERE id = $1", [id])).rows[0];
  if (!b) throw new Salah("Batch impor tidak ditemukan.");
  await catat(k, "impor.unduh_asli", "impor_batch", id, { nomor: b.nomor, sha256: b.sha256 });
  return { nama: b.nama_file as string, format: b.format as FormatBerkas, isi: b.file_asli as Buffer };
}
