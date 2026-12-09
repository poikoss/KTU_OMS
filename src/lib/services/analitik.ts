import { cakupanGudang, cakupanSite, punya } from "../izin";
import { STATUS_RITASE } from "./insentif";
import { semuaLokasi, wajibIzin, type Ktx } from "./konteks";
import { periodePembanding, type Rentang, type SaringanLaporan, type Satuan } from "../periode-laporan";

/*
 * Dashboard Laporan: satu-satunya tempat grafik di KTU-OMS.
 * Aturan angka (sama dengan Beranda & laporan rinci):
 * - Setiap bagian dihitung hanya bila pengguna memegang izinnya, disaring cakupan site/gudang yang sama dengan
 *   halaman modulnya; bagian tanpa izin bernilai undefined (tidak ditampilkan), bukan nol. RLS tetap berlaku.
 * - Jumlah barang tidak dijumlahkan lintas barang (satuan berbeda): aktivitas stok dihitung sebagai baris pergerakan.
 * - Satu dokumen dihitung satu kali (tidak ada JOIN yang menggandakan baris sebelum count/sum).
 * - Median yang tidak punya data bernilai null ("—"), bukan 0.
 * - Insentif: hanya jumlah rit; tidak ada nilai rupiah sampai formula KTU divalidasi.
 */

const n = (v: unknown) => Number(v ?? 0);
const nOps = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const tanpaBatas = <T,>(c: "SEMUA" | T[]) => (c === "SEMUA" ? null : c);
/** Tanggal WIB dari kolom timestamptz. */
const wib = (kol: string) => `(${kol} AT TIME ZONE 'Asia/Jakarta')::date`;
const TERBIT = wib("r0.diputus_pada");
const RIT_BERLAKU = "status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')";

export interface Ember { awal: string; [kunci: string]: string | number | null }
export interface Kategori { label: string; nilai: number; [kunci: string]: string | number | null }

export interface AngkaPeriode {
  stokMasuk?: number; stokKeluar?: number;
  prDibuat?: number;
  poTerbit?: number; nilaiPembelian?: number; medianPrKePo?: number | null; medianPoKeTerima?: number | null;
  sjDikirim?: number; sjDiterima?: number; sjDiterimaTanpaSelisih?: number; medianJamKirim?: number | null;
  rit?: number; catatanRit?: number; driverRit?: number;
  karyawanMasuk?: number;
}

/** Konteks kueri: cakupan izin + saringan, dipakai ulang untuk periode kini & pembanding agar definisinya identik. */
async function siapkan(k: Ktx, f: SaringanLaporan) {
  const lok = await semuaLokasi(k.db);
  const semuaSite = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id as string);
  const gudang = (izin: string) => tanpaBatas(cakupanGudang(k.u, izin, lok));
  const site = (izin: string) => tanpaBatas(cakupanSite(k.u, izin, lok, semuaSite));
  const boleh = {
    stok: punya(k.u, "stok.lihat"), pr: punya(k.u, "pr.lihat"), po: punya(k.u, "po.lihat"),
    harga: punya(k.u, "po.lihat") && punya(k.u, "harga.lihat"), sj: punya(k.u, "sj.lihat"),
    rit: punya(k.u, "insentif.lihat"), karyawan: punya(k.u, "karyawan.lihat"),
  };

  // Potongan WHERE per sumber. Parameter $1/$2 selalu rentang tanggal; sisanya berurutan setelahnya.
  const stok = { w: `($3::uuid[] IS NULL OR m.gudang_id = ANY($3)) AND ($4::uuid IS NULL OR m.gudang_id = $4) AND ($5::uuid IS NULL OR g.site_id = $5) AND ($6::uuid IS NULL OR b.kategori_id = $6)`,
    p: [gudang("stok.lihat"), f.gudang, f.site, f.kategori], dari: "stok_mutasi m JOIN gudang g ON g.id = m.gudang_id JOIN barang b ON b.id = m.barang_id" };
  const pr = { w: `($3::uuid[] IS NULL OR pr.site_id = ANY($3)) AND ($4::uuid IS NULL OR pr.site_id = $4)
      AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM pr_baris x JOIN barang b ON b.id = x.barang_id WHERE x.pr_id = pr.id AND b.kategori_id = $5))`,
    p: [site("pr.lihat"), f.site, f.kategori] };
  const po = { w: `($3::uuid[] IS NULL OR po.site_tujuan_id = ANY($3)) AND ($4::uuid IS NULL OR po.site_tujuan_id = $4) AND ($5::uuid IS NULL OR po.gudang_tujuan_id = $5)
      AND ($6::uuid IS NULL OR EXISTS (SELECT 1 FROM po_baris x JOIN barang b ON b.id = x.barang_id WHERE x.po_id = po.id AND b.kategori_id = $6))`,
    p: [site("po.lihat"), f.site, f.gudang, f.kategori] };
  const sjC = { g: gudang("sj.lihat"), s: site("sj.lihat") };
  const sj = { w: `($3::uuid[] IS NULL OR sj.gudang_asal_id = ANY($3) OR sj.site_tujuan_id = ANY($4::uuid[])) AND ($5::uuid IS NULL OR sj.site_tujuan_id = $5)
      AND ($6::uuid IS NULL OR sj.gudang_asal_id = $6)
      AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM surat_jalan_baris x JOIN barang b ON b.id = x.barang_id WHERE x.surat_jalan_id = sj.id AND b.kategori_id = $7))`,
    p: [sjC.g, sjC.s, f.site, f.gudang, f.kategori] };
  const rit = { cte: `WITH r AS (SELECT r.*, ${STATUS_RITASE} AS status_ritase FROM ritase r WHERE ($3::uuid[] IS NULL OR r.site_id = ANY($3)) AND ($4::uuid IS NULL OR r.site_id = $4))`,
    p: [site("insentif.lihat"), f.site] };
  return { boleh, stok, pr, po, sj, rit, siteSaring: f.site };
}
type Siap = Awaited<ReturnType<typeof siapkan>>;

/** Angka ringkasan satu periode. Dipanggil untuk periode kini dan pembanding dengan definisi yang sama. */
async function angkaPeriode(k: Ktx, s: Siap, r: Rentang): Promise<AngkaPeriode> {
  const a: AngkaPeriode = {};
  const t = [r.dari, r.sampai];
  if (s.boleh.stok) {
    const x = (await k.db.query(`SELECT count(*) FILTER (WHERE m.jenis = 'MASUK') AS masuk, count(*) FILTER (WHERE m.jenis = 'KELUAR') AS keluar
      FROM ${s.stok.dari} WHERE m.tanggal BETWEEN $1 AND $2 AND ${s.stok.w}`, [...t, ...s.stok.p])).rows[0];
    a.stokMasuk = n(x.masuk); a.stokKeluar = n(x.keluar);
  }
  if (s.boleh.pr) a.prDibuat = n((await k.db.query(`SELECT count(*) AS n FROM pr WHERE pr.tanggal BETWEEN $1 AND $2 AND ${s.pr.w}`, [...t, ...s.pr.p])).rows[0].n);
  if (s.boleh.po) {
    // PO terbit = revisi 0 disetujui dalam periode (satu baris per PO). Waktu proses dihitung dari PO yang sama.
    const x = (await k.db.query(`
      WITH t AS (SELECT po.id, po.pr_id, ${TERBIT} AS terbit FROM po JOIN po_revisi r0 ON r0.po_id = po.id AND r0.revisi_no = 0 AND r0.status = 'DISETUJUI' WHERE ${s.po.w})
      SELECT (SELECT count(*) FROM t WHERE terbit BETWEEN $1 AND $2) AS terbit,
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY t.terbit - pr.tanggal) FROM t JOIN pr ON pr.id = t.pr_id WHERE t.terbit BETWEEN $1 AND $2) AS pr_ke_po,
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY p.pertama - t.terbit) FROM t
           JOIN (SELECT po_id, min(tanggal) AS pertama FROM penerimaan GROUP BY po_id) p ON p.po_id = t.id WHERE p.pertama BETWEEN $1 AND $2) AS po_ke_terima`,
      [...t, ...s.po.p])).rows[0];
    a.poTerbit = n(x.terbit); a.medianPrKePo = nOps(x.pr_ke_po); a.medianPoKeTerima = nOps(x.po_ke_terima);
  }
  if (s.boleh.harga) a.nilaiPembelian = n((await k.db.query(nilaiSql(null), [...t, ...s.po.p])).rows[0].v);
  if (s.boleh.sj) {
    const x = (await k.db.query(`SELECT
        count(*) FILTER (WHERE ${wib("sj.dikirim_pada")} BETWEEN $1 AND $2) AS dikirim,
        count(*) FILTER (WHERE sj.status = 'DITERIMA' AND ${wib("sj.diterima_pada")} BETWEEN $1 AND $2) AS diterima,
        count(*) FILTER (WHERE sj.status = 'DITERIMA' AND ${wib("sj.diterima_pada")} BETWEEN $1 AND $2
          AND NOT EXISTS (SELECT 1 FROM surat_jalan_baris x WHERE x.surat_jalan_id = sj.id AND x.qty_terima IS DISTINCT FROM x.qty_kirim)) AS tanpa_selisih,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM sj.diterima_pada - sj.dikirim_pada) / 3600)
          FILTER (WHERE sj.status = 'DITERIMA' AND ${wib("sj.diterima_pada")} BETWEEN $1 AND $2) AS jam
      FROM surat_jalan sj WHERE ${s.sj.w}`, [...t, ...s.sj.p])).rows[0];
    a.sjDikirim = n(x.dikirim); a.sjDiterima = n(x.diterima); a.sjDiterimaTanpaSelisih = n(x.tanpa_selisih); a.medianJamKirim = nOps(x.jam);
  }
  if (s.boleh.rit) {
    const x = (await k.db.query(`${s.rit.cte} SELECT coalesce(sum(jumlah_rit), 0) AS rit, count(*) AS catatan, count(DISTINCT driver_karyawan_id) AS driver
      FROM r WHERE r.tanggal BETWEEN $1 AND $2 AND ${RIT_BERLAKU}`, [...t, ...s.rit.p])).rows[0];
    a.rit = n(x.rit); a.catatanRit = n(x.catatan); a.driverRit = n(x.driver);
  }
  if (s.boleh.karyawan) a.karyawanMasuk = n((await k.db.query(
    "SELECT count(*) AS n FROM karyawan kr WHERE kr.tanggal_masuk BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR kr.site_id = $3)", [...t, s.siteSaring])).rows[0].n);
  return a;
}

/**
 * Nilai pembelian = jumlah subtotal baris pada revisi PO yang berlaku (sebelum PPN & biaya tambahan), untuk PO yang
 * terbit dalam periode dan tidak dibatalkan. Dengan saringan kategori, hanya baris kategori itu yang dijumlahkan.
 * Satu baris PO dijumlahkan sekali (join ke revisi berlaku saja).
 */
function nilaiSql(satuan: Satuan | null) {
  const ember = satuan ? `date_trunc('${satuan}', ${TERBIT})::date` : null;
  return `SELECT ${ember ? `to_char(${ember}, 'YYYY-MM-DD') AS b, ` : ""}coalesce(sum(br.subtotal), 0) AS v
    FROM po JOIN po_revisi r0 ON r0.po_id = po.id AND r0.revisi_no = 0 AND r0.status = 'DISETUJUI'
    JOIN po_revisi rb ON rb.po_id = po.id AND rb.revisi_no = coalesce(po.revisi_berlaku, 0)
    JOIN po_baris_revisi br ON br.po_revisi_id = rb.id JOIN po_baris pb ON pb.id = br.po_baris_id LEFT JOIN barang bb ON bb.id = pb.barang_id
    WHERE ${TERBIT} BETWEEN $1 AND $2 AND po.status IN ('TERBIT','DITUTUP')
      AND ($3::uuid[] IS NULL OR po.site_tujuan_id = ANY($3)) AND ($4::uuid IS NULL OR po.site_tujuan_id = $4) AND ($5::uuid IS NULL OR po.gudang_tujuan_id = $5)
      AND ($6::uuid IS NULL OR bb.kategori_id = $6)${ember ? " GROUP BY 1" : ""}`;
}

/** Deret per ember waktu (hari/minggu/bulan) untuk satu periode; ember tanpa kejadian bernilai 0 (memang tidak ada kejadian). */
async function deret(k: Ktx, s: Siap, r: Rentang, satuan: Satuan) {
  const t = [r.dari, r.sampai];
  const e = (kol: string) => `to_char(date_trunc('${satuan}', ${kol})::date, 'YYYY-MM-DD')`;
  const ember: Ember[] = (await k.db.query(
    `SELECT to_char(g::date, 'YYYY-MM-DD') AS awal FROM generate_series(date_trunc('${satuan}', $1::date), $2::date, interval '1 ${satuan}') g`, t))
    .rows.map((x) => ({ awal: x.awal as string }));
  const isi = (rows: Record<string, unknown>[], kunci: string[]) => {
    const peta = new Map(rows.map((x) => [x.b as string, x]));
    for (const em of ember) for (const kk of kunci) em[kk] = n(peta.get(em.awal)?.[kk]);
  };
  if (s.boleh.stok) isi((await k.db.query(`SELECT ${e("m.tanggal")} AS b, count(*) FILTER (WHERE m.jenis = 'MASUK') AS stok_masuk,
      count(*) FILTER (WHERE m.jenis = 'KELUAR') AS stok_keluar FROM ${s.stok.dari} WHERE m.tanggal BETWEEN $1 AND $2 AND ${s.stok.w} GROUP BY 1`, [...t, ...s.stok.p])).rows, ["stok_masuk", "stok_keluar"]);
  if (s.boleh.pr) isi((await k.db.query(`SELECT ${e("pr.tanggal")} AS b, count(*) AS pr FROM pr WHERE pr.tanggal BETWEEN $1 AND $2 AND ${s.pr.w} GROUP BY 1`, [...t, ...s.pr.p])).rows, ["pr"]);
  if (s.boleh.po) isi((await k.db.query(`SELECT ${e(TERBIT)} AS b, count(*) AS po FROM po JOIN po_revisi r0 ON r0.po_id = po.id AND r0.revisi_no = 0 AND r0.status = 'DISETUJUI'
      WHERE ${TERBIT} BETWEEN $1 AND $2 AND ${s.po.w} GROUP BY 1`, [...t, ...s.po.p])).rows, ["po"]);
  if (s.boleh.harga) isi((await k.db.query(nilaiSql(satuan), [...t, ...s.po.p])).rows.map((x) => ({ b: x.b, nilai: x.v })), ["nilai"]);
  if (s.boleh.sj) {
    isi((await k.db.query(`SELECT ${e(wib("sj.dikirim_pada"))} AS b, count(*) AS sj_kirim FROM surat_jalan sj WHERE ${wib("sj.dikirim_pada")} BETWEEN $1 AND $2 AND ${s.sj.w} GROUP BY 1`, [...t, ...s.sj.p])).rows, ["sj_kirim"]);
    isi((await k.db.query(`SELECT ${e(wib("sj.diterima_pada"))} AS b, count(*) AS sj_terima FROM surat_jalan sj WHERE sj.status = 'DITERIMA' AND ${wib("sj.diterima_pada")} BETWEEN $1 AND $2 AND ${s.sj.w} GROUP BY 1`, [...t, ...s.sj.p])).rows, ["sj_terima"]);
  }
  if (s.boleh.rit) isi((await k.db.query(`${s.rit.cte} SELECT ${e("r.tanggal")} AS b, coalesce(sum(jumlah_rit), 0) AS rit FROM r WHERE r.tanggal BETWEEN $1 AND $2 AND ${RIT_BERLAKU} GROUP BY 1`, [...t, ...s.rit.p])).rows, ["rit"]);
  return ember;
}

/** Rincian per kategori (status, gudang, site, barang, jabatan) untuk periode terpilih. */
async function rincian(k: Ktx, s: Siap, r: Rentang) {
  const siteSaring = s.siteSaring;
  const t = [r.dari, r.sampai];
  // Semua kolom selain label/satuan adalah angka (count/sum dikembalikan pg sebagai teks).
  const q = async (sql: string, p: unknown[]) => (await k.db.query(sql, p)).rows.map((x) =>
    Object.fromEntries(Object.entries(x).map(([kk, v]) => [kk, kk === "label" || kk === "satuan" ? String(v) : n(v)]))) as Kategori[];
  return {
    prStatus: s.boleh.pr ? await q(`SELECT pr.status AS label, count(*) AS nilai FROM pr WHERE pr.tanggal BETWEEN $1 AND $2 AND ${s.pr.w} GROUP BY 1 ORDER BY 2 DESC, 1`, [...t, ...s.pr.p]) : undefined,
    poStatus: s.boleh.po ? await q(`SELECT po.status AS label, count(*) AS nilai FROM po WHERE po.tanggal BETWEEN $1 AND $2 AND ${s.po.w} GROUP BY 1 ORDER BY 2 DESC, 1`, [...t, ...s.po.p]) : undefined,
    stokGudang: s.boleh.stok ? await q(`SELECT g.nama AS label, count(*) FILTER (WHERE m.jenis = 'KELUAR') AS nilai, count(*) FILTER (WHERE m.jenis = 'MASUK') AS masuk
      FROM ${s.stok.dari} WHERE m.tanggal BETWEEN $1 AND $2 AND ${s.stok.w} GROUP BY g.id, g.nama HAVING count(*) FILTER (WHERE m.jenis = 'KELUAR') > 0 ORDER BY 2 DESC, 1`, [...t, ...s.stok.p]) : undefined,
    stokSite: s.boleh.stok ? await q(`SELECT st.nama AS label, count(*) FILTER (WHERE m.jenis = 'MASUK') AS masuk, count(*) FILTER (WHERE m.jenis = 'KELUAR') AS keluar, count(*) FILTER (WHERE m.jenis IN ('MASUK','KELUAR')) AS nilai
      FROM ${s.stok.dari} JOIN site st ON st.id = g.site_id WHERE m.tanggal BETWEEN $1 AND $2 AND ${s.stok.w} GROUP BY st.id, st.nama HAVING count(*) FILTER (WHERE m.jenis IN ('MASUK','KELUAR')) > 0 ORDER BY 4 DESC, 1`, [...t, ...s.stok.p]) : undefined,
    barangKeluar: s.boleh.stok ? await q(`SELECT b.nama AS label, sat.kode AS satuan, count(*) AS nilai, -sum(m.qty) AS qty
      FROM ${s.stok.dari} JOIN satuan sat ON sat.id = b.satuan_id WHERE m.jenis = 'KELUAR' AND m.tanggal BETWEEN $1 AND $2 AND ${s.stok.w}
      GROUP BY b.id, b.nama, sat.kode ORDER BY 3 DESC, 1 LIMIT 8`, [...t, ...s.stok.p]) : undefined,
    sjStatus: s.boleh.sj ? await q(`SELECT sj.status AS label, count(*) AS nilai FROM surat_jalan sj WHERE sj.tanggal BETWEEN $1 AND $2 AND ${s.sj.w} GROUP BY 1 ORDER BY 2 DESC, 1`, [...t, ...s.sj.p]) : undefined,
    sjSite: s.boleh.sj ? await q(`SELECT st.nama AS label, count(*) AS nilai FROM surat_jalan sj JOIN site st ON st.id = sj.site_tujuan_id
      WHERE ${wib("sj.dikirim_pada")} BETWEEN $1 AND $2 AND ${s.sj.w} GROUP BY st.id, st.nama ORDER BY 2 DESC, 1`, [...t, ...s.sj.p]) : undefined,
    // Tenaga kerja = posisi saat ini (bukan per periode); saringan site berlaku.
    karyawanSite: s.boleh.karyawan ? await q(`SELECT coalesce(st.nama, 'Belum ditempatkan') AS label, count(*) AS nilai FROM karyawan kr LEFT JOIN site st ON st.id = kr.site_id
      WHERE kr.status_aktif = 'AKTIF' AND ($1::uuid IS NULL OR kr.site_id = $1) GROUP BY 1 ORDER BY 2 DESC, 1`, [siteSaring]) : undefined,
    karyawanJabatan: s.boleh.karyawan ? await q(`SELECT coalesce(nullif(trim(kr.jabatan), ''), 'Belum diisi') AS label, count(*) AS nilai FROM karyawan kr
      WHERE kr.status_aktif = 'AKTIF' AND ($1::uuid IS NULL OR kr.site_id = $1) GROUP BY 1 ORDER BY 2 DESC, 1`, [siteSaring]) : undefined,
    karyawanStatus: s.boleh.karyawan ? (await k.db.query(`SELECT count(*) FILTER (WHERE status_aktif = 'AKTIF') AS aktif, count(*) FILTER (WHERE status_aktif = 'NONAKTIF') AS nonaktif,
      count(*) FILTER (WHERE status_aktif = 'AKTIF' AND site_id IS NULL) AS tanpa_site FROM karyawan kr WHERE ($1::uuid IS NULL OR kr.site_id = $1)`, [siteSaring])).rows.map((x) => ({ aktif: n(x.aktif), nonaktif: n(x.nonaktif), tanpaSite: n(x.tanpa_site) }))[0] : undefined,
  };
}

/**
 * Tanggal catatan pertama per sumber data. Periode sebelum tanggal ini tidak punya catatan di sistem:
 * nilainya "tidak tersedia", bukan nol, sehingga perubahan terhadap periode itu tidak dihitung.
 */
async function awalCatatan(k: Ktx) {
  const x = (await k.db.query(`SELECT (SELECT min(tanggal) FROM stok_mutasi)::text AS stok, (SELECT min(tanggal) FROM pr)::text AS pr,
    (SELECT min(tanggal) FROM po)::text AS po, (SELECT min(tanggal) FROM surat_jalan)::text AS sj, (SELECT min(tanggal) FROM ritase)::text AS rit`)).rows[0];
  return x as { stok: string | null; pr: string | null; po: string | null; sj: string | null; rit: string | null };
}

/** Pilihan saringan yang boleh dipakai pengguna (gudang/site dalam cakupannya). */
export async function pilihanSaringan(k: Ktx) {
  const lok = await semuaLokasi(k.db);
  const site = (await k.db.query("SELECT id, nama FROM site WHERE aktif ORDER BY nama")).rows as { id: string; nama: string }[];
  const gudang = (await k.db.query("SELECT g.id, g.nama, g.site_id FROM gudang g WHERE g.aktif ORDER BY g.nama")).rows as { id: string; nama: string; site_id: string }[];
  const kategori = (await k.db.query("SELECT id, nama FROM kategori WHERE aktif ORDER BY nama")).rows as { id: string; nama: string }[];
  // Gudang yang tampil = gudang tempat pengguna boleh melihat stok atau surat jalan.
  const gs = [cakupanGudang(k.u, "stok.lihat", lok), cakupanGudang(k.u, "sj.lihat", lok)];
  const gudangBoleh = gs.includes("SEMUA") ? gudang : gudang.filter((g) => gs.some((c) => c !== "SEMUA" && c.includes(g.id)));
  return { site, gudang: gudangBoleh, kategori };
}

export async function dasborLaporan(k: Ktx, f: SaringanLaporan) {
  await wajibIzin(k, "laporan.lihat");
  const s = await siapkan(k, f);
  const kini: Rentang = { dari: f.dari, sampai: f.sampai };
  const banding = periodePembanding(f);
  return {
    boleh: s.boleh, banding,
    angka: await angkaPeriode(k, s, kini),
    angkaBanding: banding ? await angkaPeriode(k, s, banding) : null,
    deret: await deret(k, s, kini, f.satuan),
    // Perbandingan bulan ke bulan: bulan kalender penuh yang bersinggungan dengan periode, ditambah satu bulan sebelumnya
    // sebagai titik awal perubahan. Bulan terakhir berjalan hanya s.d. tanggal akhir periode.
    bulanan: await deret(k, s, { dari: new Date(Date.UTC(Number(f.dari.slice(0, 4)), Number(f.dari.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10), sampai: f.sampai }, "month"),
    rincian: await rincian(k, s, kini),
    awal: await awalCatatan(k),
  };
}
export type DasborLaporan = Awaited<ReturnType<typeof dasborLaporan>>;
