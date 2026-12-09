import { adaPenugasan, bolehMemutus, cakupanGudang, cakupanSite, punya, type JenisPersetujuan } from "../izin";
import { semuaLokasi, wajibIzin, type Ktx } from "./konteks";
import { nilaiPengaturan } from "./pengaturan";
import { cariAudit } from "./jejak";
import { AksesDitolak } from "../galat";
import { STATUS_RITASE } from "./insentif";

export interface Ajuan { jenis: JenisPersetujuan; id: string; nomor: string; judul: string; pembuat: string; waktu: string; href: string; bolehPutus: boolean; alasan?: string }

/** Kotak persetujuan: semua dokumen berstatus DIAJUKAN yang bisa diputus pengguna ini. */
export async function daftarAjuan(k: Ktx): Promise<Ajuan[]> {
  if (!adaPenugasan(k.u)) return [];
  const r = await k.db.query(`
    SELECT 'PR' AS jenis, pr.id, pr.nomor, 'Permintaan barang · ' || s.nama AS judul, pr.dibuat_oleh, p.nama_tampil AS pembuat, pr.dibuat_pada AS waktu, pr.site_id, '/pembelian/pr/' || pr.id AS href
      FROM pr JOIN site s ON s.id = pr.site_id JOIN pengguna_nama p ON p.id = pr.dibuat_oleh WHERE pr.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'PO', r.id, po.nomor || CASE WHEN r.revisi_no > 0 THEN ' rev.' || r.revisi_no ELSE '' END,
           CASE WHEN r.revisi_no = 0 THEN 'Penerbitan PO · ' ELSE 'Revisi PO · ' END || v.nama, r.dibuat_oleh, p.nama_tampil, r.dibuat_pada, po.site_tujuan_id, '/pembelian/po/' || po.id
      FROM po_revisi r JOIN po ON po.id = r.po_id JOIN vendor v ON v.id = po.vendor_id JOIN pengguna_nama p ON p.id = r.dibuat_oleh WHERE r.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'KOREKSI_STOK', ks.id, ks.nomor, 'Koreksi stok (' || lower(ks.tipe) || ') · ' || g.nama, ks.dibuat_oleh, p.nama_tampil, ks.dibuat_pada, g.site_id, '/stok/koreksi/' || ks.id
      FROM koreksi_stok ks JOIN gudang g ON g.id = ks.gudang_id JOIN pengguna_nama p ON p.id = ks.dibuat_oleh WHERE ks.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'RETUR', rt.id, rt.nomor, 'Retur ke vendor · ' || po.nomor, rt.dibuat_oleh, p.nama_tampil, rt.dibuat_pada, po.site_tujuan_id, '/pembelian/po/' || po.id || '#retur'
      FROM retur rt JOIN po ON po.id = rt.po_id JOIN pengguna_nama p ON p.id = rt.dibuat_oleh WHERE rt.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'FAKTUR', f.id, f.nomor, 'Faktur ' || f.nomor_faktur_vendor || ' · ' || po.nomor, f.dibuat_oleh, p.nama_tampil, f.dibuat_pada, po.site_tujuan_id, '/pembelian/po/' || po.id || '#faktur'
      FROM faktur f JOIN po ON po.id = f.po_id JOIN pengguna_nama p ON p.id = f.dibuat_oleh WHERE f.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'NOTA', n.id, n.nomor, 'Nota ' || lower(n.jenis) || ' · ' || f.nomor, n.dibuat_oleh, p.nama_tampil, n.dibuat_pada, po.site_tujuan_id, '/pembelian/po/' || po.id || '#nota'
      FROM nota n JOIN faktur f ON f.id = n.faktur_id JOIN po ON po.id = f.po_id JOIN pengguna_nama p ON p.id = n.dibuat_oleh WHERE n.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'ATURAN', a.id, a.kode_aturan || ' v' || a.versi, 'Versi aturan · ' || a.kode_aturan, a.dibuat_oleh, p.nama_tampil, a.dibuat_pada, NULL, '/insentif#aturan'
      FROM aturan_versi a JOIN pengguna_nama p ON p.id = a.dibuat_oleh WHERE a.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'KOREKSI_RITASE', kr.id, kr.nomor, CASE kr.jenis WHEN 'BATAL' THEN 'Pembatalan ritase · ' ELSE 'Perubahan ritase · ' END || s.nama
             || coalesce(' · periode ' || (SELECT ip.kode FROM insentif_periode ip JOIN ritase r ON r.id = kr.ritase_id WHERE r.tanggal BETWEEN ip.mulai AND ip.selesai), ''),
           kr.dibuat_oleh, p.nama_tampil, kr.dibuat_pada, kr.site_id, '/insentif/ritase/' || kr.ritase_id
      FROM koreksi_ritase kr JOIN site s ON s.id = kr.site_id JOIN pengguna_nama p ON p.id = kr.dibuat_oleh WHERE kr.status = 'DIAJUKAN'
    UNION ALL
    SELECT 'TUTUP_PERIODE', t.id, t.nomor, 'Penutupan periode insentif · ' || ip.kode,
           t.dibuat_oleh, p.nama_tampil, t.dibuat_pada, NULL::uuid, '/insentif/periode/' || t.periode_id
      FROM penutupan_periode t JOIN insentif_periode ip ON ip.id = t.periode_id JOIN pengguna_nama p ON p.id = t.dibuat_oleh WHERE t.status = 'DIAJUKAN'
    ORDER BY waktu`);
  return r.rows
    .filter((x) => k.u.peran === "ADMIN" || k.u.penugasan.some((p) => p.jenis === x.jenis))
    .map((x) => {
      const c = bolehMemutus(k.u, x.jenis, x.site_id, [x.dibuat_oleh]);
      return { jenis: x.jenis, id: x.id, nomor: x.nomor, judul: x.judul, pembuat: x.pembuat, waktu: x.waktu, href: x.href, bolehPutus: c.ok, alasan: c.alasan };
    });
}

/**
 * Halaman Persetujuan: syaratnya sama dengan menu (adaPenugasan). Tanpa penugasan, akses ditolak
 * di server dan penolakannya tercatat di audit, bukan sekadar menampilkan daftar kosong.
 * (Badge menu dan Beranda tetap memakai daftarAjuan, yang mengembalikan daftar kosong.)
 */
export async function halamanPersetujuan(k: Ktx): Promise<Ajuan[]> {
  if (!adaPenugasan(k.u)) throw new AksesDitolak("Anda belum ditugaskan untuk menyetujui dokumen apa pun.", "persetujuan.lihat");
  return daftarAjuan(k);
}

const n = (v: unknown) => Number(v ?? 0);
const tanpaBatas = <T,>(c: "SEMUA" | T[]) => (c === "SEMUA" ? null : c);
/** Awal bulan & tanggal hari ini menurut WIB, agar batas "bulan ini" tidak bergeser karena zona waktu server. */
const AWAL_BULAN = "date_trunc('month', (now() AT TIME ZONE 'Asia/Jakarta'))::date";

export interface DokSaya { jenis: JenisPersetujuan; nomor: string; judul: string; status: string; waktu: string; diputus_pada: string | null; href: string }
export interface Perhatian { kode: string; teks: string; jumlah: number; href?: string }

/**
 * Data beranda. Setiap bagian hanya dihitung bila pengguna memegang izinnya, dan disaring
 * sesuai cakupan gudang/site yang sama dengan halaman daftarnya. Tidak ada angka karangan:
 * bagian yang tidak boleh dilihat bernilai undefined, bukan nol.
 */
export async function dasbor(k: Ktx) {
  await wajibIzin(k, "dashboard.lihat");
  const lok = await semuaLokasi(k.db);
  const semuaSite = (await k.db.query("SELECT id FROM site")).rows.map((r) => r.id as string);
  const site = (izin: string) => tanpaBatas(cakupanSite(k.u, izin, lok, semuaSite));
  const gudang = (izin: string) => tanpaBatas(cakupanGudang(k.u, izin, lok));
  const perhatian: Perhatian[] = [];

  // ---- Pekerjaan pribadi (semua peran) -----------------------------------------------------
  const ajuanSaya = (await k.db.query(`
    SELECT * FROM (
      SELECT 'PR' AS jenis, nomor, 'Permintaan barang' AS judul, status, dibuat_pada AS waktu, diputus_pada, '/pembelian/pr/' || id AS href FROM pr WHERE dibuat_oleh = $1
      UNION ALL
      SELECT 'PO', po.nomor || CASE WHEN r.revisi_no > 0 THEN ' rev.' || r.revisi_no ELSE '' END, CASE WHEN r.revisi_no = 0 THEN 'Penerbitan PO' ELSE 'Revisi PO' END,
             r.status, r.dibuat_pada, r.diputus_pada, '/pembelian/po/' || po.id FROM po_revisi r JOIN po ON po.id = r.po_id WHERE r.dibuat_oleh = $1
      UNION ALL
      SELECT 'KOREKSI_STOK', nomor, 'Koreksi stok', status, dibuat_pada, diputus_pada, '/stok/koreksi/' || id FROM koreksi_stok WHERE dibuat_oleh = $1 AND status <> 'DIBATALKAN'
      UNION ALL
      SELECT 'RETUR', rt.nomor, 'Retur ke vendor', rt.status, rt.dibuat_pada, rt.diputus_pada, '/pembelian/po/' || p.po_id || '#retur' FROM retur rt JOIN penerimaan p ON p.id = rt.penerimaan_id WHERE rt.dibuat_oleh = $1
      UNION ALL
      SELECT 'FAKTUR', nomor, 'Faktur vendor', status, dibuat_pada, diputus_pada, '/pembelian/po/' || po_id || '#faktur' FROM faktur WHERE dibuat_oleh = $1
      UNION ALL
      SELECT 'NOTA', n.nomor, 'Nota ' || lower(n.jenis), n.status, n.dibuat_pada, n.diputus_pada, '/pembelian/po/' || f.po_id || '#nota' FROM nota n JOIN faktur f ON f.id = n.faktur_id WHERE n.dibuat_oleh = $1
    ) x
    WHERE status = 'DIAJUKAN' OR diputus_pada >= now() - interval '14 days' OR (status = 'DIBATALKAN' AND waktu >= now() - interval '14 days')
    ORDER BY (status = 'DIAJUKAN') DESC, coalesce(diputus_pada, waktu) DESC LIMIT 8`, [k.u.id])).rows as DokSaya[];

  // RLS audit_log: setiap orang boleh membaca jejak tindakannya sendiri.
  const aktivitasSaya = (await k.db.query(
    `SELECT id, aksi, entitas, hasil, waktu FROM audit_log WHERE pengguna_id = $1 AND aksi NOT LIKE 'auth.%' ORDER BY id DESC LIMIT 6`, [k.u.id])).rows as
    { id: string; aksi: string; entitas: string | null; hasil: string; waktu: string }[];

  const drafSJSaya = punya(k.u, "sj.buat") ? (await k.db.query(
    `SELECT sj.id, sj.nomor, sj.tanggal, s.nama AS site_tujuan FROM surat_jalan sj JOIN site s ON s.id = sj.site_tujuan_id
     WHERE sj.status = 'DRAF' AND sj.dibuat_oleh = $1 ORDER BY sj.dibuat_pada LIMIT 5`, [k.u.id])).rows as { id: string; nomor: string; tanggal: string; site_tujuan: string }[] : undefined;

  const ajuan = await daftarAjuan(k);

  // ---- Persediaan --------------------------------------------------------------------------
  let stok;
  if (punya(k.u, "stok.lihat")) {
    const g = gudang("stok.lihat");
    const s = (await k.db.query(
      `SELECT (SELECT count(*) FROM barang WHERE aktif) AS barang_aktif,
              (SELECT count(*) FROM stok_saldo WHERE ($1::uuid[] IS NULL OR gudang_id = ANY($1)) AND saldo > 0) AS posisi_ada,
              (SELECT count(*) FROM stok_saldo WHERE ($1::uuid[] IS NULL OR gudang_id = ANY($1)) AND saldo < 0) AS posisi_minus,
              (SELECT count(*) FROM stok_mutasi WHERE jenis = 'MASUK' AND tanggal >= ${AWAL_BULAN} AND ($1::uuid[] IS NULL OR gudang_id = ANY($1))) AS trx_masuk,
              (SELECT count(*) FROM stok_mutasi WHERE jenis = 'KELUAR' AND tanggal >= ${AWAL_BULAN} AND ($1::uuid[] IS NULL OR gudang_id = ANY($1))) AS trx_keluar,
              (SELECT count(*) FROM koreksi_stok WHERE status = 'DIAJUKAN' AND ($1::uuid[] IS NULL OR gudang_id = ANY($1))) AS koreksi_menunggu,
              (SELECT count(*) FROM gudang WHERE ($1::uuid[] IS NULL OR id = ANY($1))) AS jumlah_gudang`, [g])).rows[0];
    const mutasi = (await k.db.query(
      `SELECT m.id, m.nomor, m.jenis, m.qty, m.tanggal, b.nama, s.kode AS satuan, g.nama AS gudang FROM stok_mutasi m JOIN barang b ON b.id = m.barang_id
       JOIN satuan s ON s.id = b.satuan_id JOIN gudang g ON g.id = m.gudang_id WHERE ($1::uuid[] IS NULL OR m.gudang_id = ANY($1))
       ORDER BY m.dibuat_pada DESC LIMIT 6`, [g])).rows as { id: string; nomor: string; jenis: string; qty: string; tanggal: string; nama: string; satuan: string; gudang: string }[];
    stok = { barangAktif: n(s.barang_aktif), posisiAda: n(s.posisi_ada), posisiMinus: n(s.posisi_minus), trxMasuk: n(s.trx_masuk), trxKeluar: n(s.trx_keluar),
      koreksiMenunggu: n(s.koreksi_menunggu), jumlahGudang: n(s.jumlah_gudang), mutasi };
    if (stok.posisiMinus) perhatian.push({ kode: "stok-minus", jumlah: stok.posisiMinus, href: "/stok",
      teks: "posisi stok bersaldo minus. Kemungkinan stok awal belum dicatat atau ada pencatatan yang terlewat; periksa riwayatnya, jangan dianggap nol." });
  }

  // ---- Distribusi --------------------------------------------------------------------------
  let distribusi;
  if (punya(k.u, "sj.lihat")) {
    const p = [gudang("sj.lihat"), site("sj.lihat")];
    const W = "($1::uuid[] IS NULL OR sj.gudang_asal_id = ANY($1) OR sj.site_tujuan_id = ANY($2::uuid[]))";
    const s = (await k.db.query(
      `SELECT count(*) FILTER (WHERE status = 'DRAF') AS draf, count(*) FILTER (WHERE status = 'DIKIRIM') AS dikirim,
              count(*) FILTER (WHERE status = 'DITERIMA' AND diterima_pada >= now() - interval '30 days') AS diterima_30,
              count(*) FILTER (WHERE status = 'DITERIMA' AND diterima_pada >= now() - interval '30 days'
                AND EXISTS (SELECT 1 FROM surat_jalan_baris b WHERE b.surat_jalan_id = sj.id AND b.qty_terima IS DISTINCT FROM b.qty_kirim))  AS selisih_30
       FROM surat_jalan sj WHERE ${W}`, p)).rows[0];
    const diJalan = (await k.db.query(
      `SELECT sj.id, sj.nomor, sj.dikirim_pada, g.nama AS gudang_asal, s.nama AS site_tujuan,
              floor(extract(epoch FROM now() - sj.dikirim_pada) / 86400)::int AS umur_hari
       FROM surat_jalan sj JOIN gudang g ON g.id = sj.gudang_asal_id JOIN site s ON s.id = sj.site_tujuan_id
       WHERE sj.status = 'DIKIRIM' AND ${W} ORDER BY sj.dikirim_pada LIMIT 5`, p)).rows as
      { id: string; nomor: string; dikirim_pada: string; gudang_asal: string; site_tujuan: string; umur_hari: number }[];
    distribusi = { draf: n(s.draf), dikirim: n(s.dikirim), diterima30: n(s.diterima_30), selisih30: n(s.selisih_30), diJalan };
    if (distribusi.selisih30) perhatian.push({ kode: "sj-selisih", jumlah: distribusi.selisih30, href: "/surat-jalan?status=DITERIMA",
      teks: "surat jalan (30 hari terakhir) diterima dengan jumlah berbeda dari yang dikirim." });
  }
  const kirimanMasuk = punya(k.u, "sj.terima") ? (await k.db.query(
    `SELECT sj.id, sj.nomor, sj.tanggal, g.nama AS gudang_asal, s.nama AS site_tujuan FROM surat_jalan sj
     JOIN gudang g ON g.id = sj.gudang_asal_id JOIN site s ON s.id = sj.site_tujuan_id
     WHERE sj.status = 'DIKIRIM' AND ($1::uuid[] IS NULL OR sj.site_tujuan_id = ANY($1)) ORDER BY sj.tanggal LIMIT 8`, [site("sj.terima")])).rows as
    { id: string; nomor: string; tanggal: string; gudang_asal: string; site_tujuan: string }[] : undefined;

  // ---- Pengadaan ---------------------------------------------------------------------------
  let pengadaan;
  if (punya(k.u, "po.lihat") || punya(k.u, "pr.lihat")) {
    const pr = punya(k.u, "pr.lihat") ? (await k.db.query(
      `SELECT count(*) FILTER (WHERE status = 'DIAJUKAN') AS menunggu, count(*) FILTER (WHERE status = 'DISETUJUI' AND NOT EXISTS (SELECT 1 FROM po WHERE po.pr_id = pr.id AND po.status <> 'DIBATALKAN')) AS belum_po
       FROM pr WHERE ($1::uuid[] IS NULL OR site_id = ANY($1))`, [site("pr.lihat")])).rows[0] : null;
    let po = null;
    if (punya(k.u, "po.lihat")) {
      const sp = site("po.lihat");
      po = (await k.db.query(
        `SELECT count(*) FILTER (WHERE status = 'DIAJUKAN') AS menunggu, count(*) FILTER (WHERE status = 'TERBIT') AS terbuka,
                count(*) FILTER (WHERE status = 'TERBIT' AND NOT EXISTS (SELECT 1 FROM penerimaan pn WHERE pn.po_id = po.id)) AS belum_diterima,
                count(*) FILTER (WHERE status = 'DITUTUP' AND ditutup_pada >= now() - interval '30 days') AS ditutup_30,
                (SELECT count(*) FROM penerimaan_baris pb JOIN penerimaan pn ON pn.id = pb.penerimaan_id JOIN po x ON x.id = pn.po_id
                  WHERE pb.tanda_selisih IS NOT NULL AND x.status = 'TERBIT' AND ($1::uuid[] IS NULL OR x.site_tujuan_id = ANY($1))) AS selisih_terima,
                (SELECT count(*) FROM faktur_baris fb JOIN faktur f ON f.id = fb.faktur_id JOIN po x ON x.id = f.po_id
                  WHERE fb.tanda_selisih IS NOT NULL AND x.status = 'TERBIT' AND ($1::uuid[] IS NULL OR x.site_tujuan_id = ANY($1))) AS selisih_faktur
         FROM po WHERE ($1::uuid[] IS NULL OR site_tujuan_id = ANY($1))`, [sp])).rows[0];
    }
    pengadaan = {
      prMenunggu: pr ? n(pr.menunggu) : undefined, prBelumPO: pr ? n(pr.belum_po) : undefined,
      poMenunggu: po ? n(po.menunggu) : undefined, poTerbuka: po ? n(po.terbuka) : undefined, poBelumDiterima: po ? n(po.belum_diterima) : undefined,
      poDitutup30: po ? n(po.ditutup_30) : undefined, selisihTerima: po ? n(po.selisih_terima) : undefined, selisihFaktur: po ? n(po.selisih_faktur) : undefined,
    };
    const sel = (pengadaan.selisihTerima ?? 0) + (pengadaan.selisihFaktur ?? 0);
    if (sel) perhatian.push({ kode: "po-selisih", jumlah: sel, href: "/pembelian/po?status=TERBIT",
      teks: "baris penerimaan/faktur bertanda selisih pada PO yang masih terbuka (jumlah datang atau harga berbeda dari PO)." });
  }

  // ---- Karyawan ----------------------------------------------------------------------------
  // ---- Insentif driver: HANYA jumlah catatan/rit (tanpa nilai rupiah; perhitungan nonaktif sampai Q-INC) ----
  const insentif = punya(k.u, "insentif.lihat") ? await (async () => {
    const st = site("insentif.lihat");
    const s = (await k.db.query(
      `WITH r AS (SELECT r.*, ${STATUS_RITASE} AS status_ritase FROM ritase r WHERE ($1::uuid[] IS NULL OR r.site_id = ANY($1))),
            hari AS (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS d)
       SELECT (SELECT coalesce(sum(jumlah_rit), 0) FROM r, hari WHERE r.tanggal = hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS rit_hari_ini,
              (SELECT count(*) FROM r, hari WHERE r.tanggal = hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS catatan_hari_ini,
              (SELECT coalesce(sum(jumlah_rit), 0) FROM r, hari WHERE r.tanggal >= ${AWAL_BULAN} AND r.tanggal <= hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS rit_bulan,
              (SELECT count(*) FROM r, hari WHERE r.tanggal >= ${AWAL_BULAN} AND r.tanggal <= hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS catatan_bulan,
              (SELECT count(DISTINCT driver_karyawan_id) FROM r, hari WHERE r.tanggal >= ${AWAL_BULAN} AND r.tanggal <= hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS driver_bulan,
              (SELECT count(*) FROM r, hari WHERE r.tanggal >= ${AWAL_BULAN} AND r.tanggal <= hari.d AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN') AND driver_karyawan_id IS NULL) AS tanpa_driver_bulan,
              (SELECT count(*) FROM koreksi_ritase x WHERE x.status = 'DIAJUKAN' AND ($1::uuid[] IS NULL OR x.site_id = ANY($1))) AS koreksi_menunggu,
              (SELECT count(*) FROM r, hari WHERE r.tanggal = hari.d AND r.dibuat_oleh = $2 AND status_ritase IN ('BERLAKU','KOREKSI_DIAJUKAN')) AS dicatat_saya_hari_ini`,
      [st, k.u.id])).rows[0];
    const periode = (await k.db.query(
      `SELECT p.id, p.kode, p.mulai::text, p.selesai::text,
              EXISTS (SELECT 1 FROM penutupan_periode t WHERE t.periode_id = p.id AND t.status = 'DISETUJUI') AS ditutup
         FROM insentif_periode p WHERE (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN p.mulai AND p.selesai ORDER BY p.mulai DESC LIMIT 1`)).rows[0] as
      { id: string; kode: string; mulai: string; selesai: string; ditutup: boolean } | undefined;
    const terbaru = (await k.db.query(
      `SELECT r.id, r.tanggal::text, r.unit, r.jumlah_rit, ${STATUS_RITASE} AS status_ritase, s.nama AS site, kr.nama AS driver
         FROM ritase r JOIN site s ON s.id = r.site_id LEFT JOIN karyawan kr ON kr.id = r.driver_karyawan_id
        WHERE ($1::uuid[] IS NULL OR r.site_id = ANY($1)) ORDER BY r.dibuat_pada DESC LIMIT 5`, [st])).rows as
      { id: string; tanggal: string; unit: string; jumlah_rit: number; status_ritase: string; site: string; driver: string | null }[];
    return { ritHariIni: n(s.rit_hari_ini), catatanHariIni: n(s.catatan_hari_ini), ritBulan: n(s.rit_bulan), catatanBulan: n(s.catatan_bulan),
      driverBulan: n(s.driver_bulan), tanpaDriverBulan: n(s.tanpa_driver_bulan), koreksiMenunggu: n(s.koreksi_menunggu),
      dicatatSayaHariIni: n(s.dicatat_saya_hari_ini), periode: periode ?? null, terbaru };
  })() : null;

  const karyawan = punya(k.u, "karyawan.lihat") ? await (async () => {
    const s = (await k.db.query(
      `SELECT count(*) FILTER (WHERE status_aktif = 'AKTIF') AS aktif, count(*) FILTER (WHERE status_aktif = 'NONAKTIF') AS nonaktif,
              count(*) FILTER (WHERE status_aktif = 'AKTIF' AND site_id IS NULL) AS tanpa_site,
              count(*) FILTER (WHERE status_aktif = 'AKTIF' AND EXISTS (SELECT 1 FROM pengguna_nama p WHERE p.karyawan_id = karyawan.id AND p.aktif)) AS punya_akun
       FROM karyawan`)).rows[0];
    const perSite = (await k.db.query(
      `SELECT coalesce(s.nama, 'Belum ditempatkan') AS site, count(*)::int AS jumlah FROM karyawan kr LEFT JOIN site s ON s.id = kr.site_id
       WHERE kr.status_aktif = 'AKTIF' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 6`)).rows as { site: string; jumlah: number }[];
    return { aktif: n(s.aktif), nonaktif: n(s.nonaktif), tanpaSite: n(s.tanpa_site), punyaAkun: n(s.punya_akun), perSite };
  })() : undefined;

  // ---- Akun & keamanan (khusus Admin) ------------------------------------------------------
  const akun = punya(k.u, "akun.kelola") ? await (async () => {
    const s = (await k.db.query(
      `SELECT count(*) FILTER (WHERE aktif) AS aktif,
              count(*) FILTER (WHERE aktif AND terkunci_sampai > now()) AS terkunci,
              count(*) FILTER (WHERE aktif AND peran_dasar IN ('ADMIN','MANAJEMEN') AND NOT mfa_aktif) AS mfa_belum,
              count(*) FILTER (WHERE aktif AND wajib_ganti_password) AS wajib_ganti,
              (SELECT count(*) FROM percobaan_login WHERE NOT berhasil AND waktu >= now() - interval '24 hours') AS gagal_24j
       FROM pengguna`)).rows[0];
    return { aktif: n(s.aktif), terkunci: n(s.terkunci), mfaBelum: n(s.mfa_belum), wajibGanti: n(s.wajib_ganti), gagal24j: n(s.gagal_24j) };
  })() : undefined;
  if (akun?.terkunci) perhatian.push({ kode: "akun-terkunci", jumlah: akun.terkunci, href: "/admin/akun", teks: "akun sedang terkunci karena salah password berulang." });
  if (akun?.mfaBelum) perhatian.push({ kode: "mfa-belum", jumlah: akun.mfaBelum, href: "/admin/akun", teks: "akun Admin/Manajemen aktif belum menyelesaikan pengaturan MFA." });
  if (akun && akun.gagal24j >= 10) perhatian.push({ kode: "login-gagal", jumlah: akun.gagal24j, teks: "percobaan masuk gagal dalam 24 jam terakhir." });

  // ---- Tren 6 bulan (untuk pemegang izin laporan) ------------------------------------------
  const tren = punya(k.u, "laporan.lihat") ? (await k.db.query(
    `WITH bln AS (SELECT generate_series(${AWAL_BULAN} - interval '5 months', ${AWAL_BULAN}, interval '1 month')::date AS awal)
     SELECT to_char(bln.awal, 'YYYY-MM') AS bulan,
       (SELECT count(*) FROM stok_mutasi m WHERE m.jenis = 'MASUK' AND m.tanggal >= bln.awal AND m.tanggal < bln.awal + interval '1 month' AND ($1::uuid[] IS NULL OR m.gudang_id = ANY($1)))::int AS masuk,
       (SELECT count(*) FROM stok_mutasi m WHERE m.jenis = 'KELUAR' AND m.tanggal >= bln.awal AND m.tanggal < bln.awal + interval '1 month' AND ($1::uuid[] IS NULL OR m.gudang_id = ANY($1)))::int AS keluar,
       (SELECT count(*) FROM surat_jalan sj WHERE sj.dikirim_pada IS NOT NULL AND (sj.dikirim_pada AT TIME ZONE 'Asia/Jakarta')::date >= bln.awal
          AND (sj.dikirim_pada AT TIME ZONE 'Asia/Jakarta')::date < bln.awal + interval '1 month' AND ($2::uuid[] IS NULL OR sj.site_tujuan_id = ANY($2)))::int AS sj_kirim,
       (SELECT count(*) FROM po_revisi r JOIN po ON po.id = r.po_id WHERE r.revisi_no = 0 AND r.status = 'DISETUJUI' AND (r.diputus_pada AT TIME ZONE 'Asia/Jakarta')::date >= bln.awal
          AND (r.diputus_pada AT TIME ZONE 'Asia/Jakarta')::date < bln.awal + interval '1 month' AND ($3::uuid[] IS NULL OR po.site_tujuan_id = ANY($3)))::int AS po_terbit
     FROM bln ORDER BY bln.awal`,
    [gudang("stok.lihat"), site("sj.lihat"), site("po.lihat")])).rows as { bulan: string; masuk: number; keluar: number; sj_kirim: number; po_terbit: number }[] : undefined;

  const arahan = await nilaiPengaturan<{ teks: string }>(k.db, "arahan_manajemen");
  return { ajuan, ajuanSaya, aktivitasSaya, drafSJSaya, stok, distribusi, kirimanMasuk, pengadaan, karyawan, akun, insentif, tren, perhatian, arahan };
}
export type Dasbor = Awaited<ReturnType<typeof dasbor>>;

/** Ringkasan aktivitas untuk beranda: memakai layanan Jejak Audit yang sama (izin, penyamaran ID login). */
export async function daftarAudit(k: Ktx, f: { batas?: number }) {
  const { baris } = await cariAudit(k, {});
  return baris.slice(0, Math.min(f.batas ?? 8, 50));
}
