// Uji integrasi beranda: angka dihitung dari database, disaring sesuai izin & cakupan site/gudang,
// dan bagian yang tidak boleh dilihat tidak dihitung sama sekali (undefined, bukan nol).
import { beforeAll, describe, expect, it } from "vitest";
import { dasbor } from "../../src/lib/services/beranda";
import { catatMutasiManual } from "../../src/lib/services/stok";
import { buatSJ, kirimSJ } from "../../src/lib/services/distribusi";
import { buatPR } from "../../src/lib/services/pembelian";
import { id, jalan, sebagai, sqlSebagai, type U, baca } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, beli: U, hr: U;
let gPusat: string, sUtara: string, sSelatan: string, barangA: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

beforeAll(async () => {
  [admin, mgr, gudang, site, beli, hr] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo", "hr.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  sSelatan = await id("SELECT id FROM site WHERE kode = 'SELATAN'");
  barangA = await id("SELECT id FROM barang WHERE part_number = 'DEMO-FO-001'");
});

describe("Beranda: bagian sesuai izin", () => {
  it("Admin melihat semua bagian termasuk akun & keamanan dan tren", async () => {
    const d = await jalan(admin, dasbor);
    for (const b of [d.stok, d.distribusi, d.pengadaan, d.karyawan, d.akun, d.tren]) expect(b).toBeDefined();
    expect(d.tren).toHaveLength(6);
  });

  it("Manajemen melihat ringkasan operasional & tren, tetapi tidak data akun", async () => {
    const d = await jalan(mgr, dasbor);
    expect(d.stok).toBeDefined(); expect(d.pengadaan?.poTerbuka).toBeDefined(); expect(d.tren).toBeDefined();
    expect(d.akun).toBeUndefined();
  });

  it("HR hanya melihat karyawan; tidak ada angka stok, pengadaan, distribusi, atau tren", async () => {
    const d = await jalan(hr, dasbor);
    expect(d.karyawan).toBeDefined();
    expect(d.stok).toBeUndefined(); expect(d.pengadaan).toBeUndefined(); expect(d.distribusi).toBeUndefined(); expect(d.tren).toBeUndefined(); expect(d.akun).toBeUndefined();
  });

  it("jumlah karyawan aktif sama dengan isi tabel karyawan", async () => {
    const d = await jalan(hr, dasbor);
    const r = await baca("SELECT count(*)::int AS n FROM karyawan WHERE status_aktif = 'AKTIF'");
    expect(d.karyawan?.aktif).toBe(r.rows[0].n);
    expect(d.karyawan?.perSite.reduce((a, s) => a + s.jumlah, 0)).toBe(r.rows[0].n);
  });

  it("Karyawan tanpa peran fungsional hanya mendapat bagian pribadi", async () => {
    const polos: U = { ...gudang, grants: [], penugasan: [] };
    const d = await jalan(polos, dasbor);
    for (const b of [d.stok, d.distribusi, d.kirimanMasuk, d.drafSJSaya, d.pengadaan, d.karyawan, d.akun, d.tren]) expect(b).toBeUndefined();
    expect(d.ajuan).toEqual([]);
    expect(Array.isArray(d.ajuanSaya)).toBe(true);
  });
});

describe("Beranda: angka dari database & cakupan", () => {
  it("transaksi masuk bulan ini dihitung per transaksi, bukan dijumlah unit lintas barang", async () => {
    const sebelum = (await jalan(gudang, dasbor)).stok!;
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Pemasok contoh", baris: [{ barangId: barangA, qty: 7 }] }));
    const sesudah = (await jalan(gudang, dasbor)).stok!;
    expect(sesudah.trxMasuk).toBe(sebelum.trxMasuk + 1);
    expect(sesudah.mutasi[0].qty).toBe("7.000");
  });

  it("kiriman ke site lain tidak terhitung di beranda PIC Site Utara, tetapi terhitung untuk Admin", async () => {
    const [a0, s0] = await Promise.all([jalan(admin, dasbor), jalan(site, dasbor)]);
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sSelatan, penerimaNama: "Penerima contoh", baris: [{ barangId: barangA, qty: 1 }] }));
    const g1 = await jalan(gudang, dasbor);
    expect(g1.drafSJSaya?.some((x) => x.id === sj)).toBe(true);
    await jalan(gudang, (k) => kirimSJ(k, sj));
    const [a1, s1, g2] = await Promise.all([jalan(admin, dasbor), jalan(site, dasbor), jalan(gudang, dasbor)]);
    expect(a1.distribusi!.dikirim).toBe(a0.distribusi!.dikirim + 1);
    expect(s1.distribusi!.dikirim).toBe(s0.distribusi!.dikirim);
    expect(s1.kirimanMasuk?.some((x) => x.id === sj)).toBe(false);
    expect(g2.drafSJSaya?.some((x) => x.id === sj)).toBe(false);
    expect(a1.distribusi!.diJalan.some((x) => x.id === sj)).toBe(true);
  });

  it("permintaan menunggu disaring per site: PIC Site Utara hanya menghitung site-nya", async () => {
    const d = await jalan(site, dasbor);
    const r = await baca("SELECT count(*)::int AS n FROM pr WHERE status = 'DIAJUKAN' AND site_id = $1", [sUtara]);
    expect(d.pengadaan?.prMenunggu).toBe(r.rows[0].n);
    expect(d.pengadaan?.poTerbuka).toBeUndefined(); // PIC Site tidak memegang po.lihat
  });

  it("pengajuan saya hanya berisi dokumen buatan sendiri", async () => {
    await jalan(site, (k) => buatPR(k, { siteId: sUtara, tanggal: hari, keperluan: "Uji beranda (contoh)", baris: [{ deskripsi: "Barang contoh", satuan: "PCS", qty: 1 }] }));
    const nomor = (await baca("SELECT nomor FROM pr WHERE keperluan = 'Uji beranda (contoh)'")).rows[0].nomor;
    const s = await jalan(site, dasbor);
    expect(s.ajuanSaya.some((a) => a.nomor === nomor && a.status === "DIAJUKAN")).toBe(true);
    const b = await jalan(beli, dasbor);
    expect(b.ajuanSaya.some((a) => a.nomor === nomor)).toBe(false);
  });

  it("aktivitas saya hanya berisi tindakan pengguna itu sendiri, tanpa catatan masuk/keluar", async () => {
    const d = await jalan(gudang, dasbor);
    expect(d.aktivitasSaya.length).toBeGreaterThan(0);
    const ids = d.aktivitasSaya.map((a) => a.id);
    const r = await sqlSebagai(admin, "SELECT DISTINCT pengguna_id FROM audit_log WHERE id = ANY($1::bigint[])", [ids]);
    expect(r.rows.map((x) => x.pengguna_id)).toEqual([gudang.id]);
    expect(d.aktivitasSaya.every((a) => !a.aksi.startsWith("auth."))).toBe(true);
  });

  it("indikator akun Admin cocok dengan tabel pengguna", async () => {
    const d = await jalan(admin, dasbor);
    const r = await baca("SELECT count(*) FILTER (WHERE aktif)::int AS aktif, count(*) FILTER (WHERE aktif AND peran_dasar IN ('ADMIN','MANAJEMEN') AND NOT mfa_aktif)::int AS mfa FROM pengguna");
    expect(d.akun?.aktif).toBe(r.rows[0].aktif);
    expect(d.akun?.mfaBelum).toBe(r.rows[0].mfa);
    expect(d.perhatian.some((p) => p.kode === "mfa-belum")).toBe(r.rows[0].mfa > 0);
  });
});

describe("Beranda: ringkasan insentif (jumlah rit saja, tanpa nilai)", () => {
  it("hanya untuk pemegang insentif.lihat; Timekeeper melihat rit miliknya bertambah; tanpa nilai rupiah", async () => {
    const { catatRitase, daftarRitase } = await import("../../src/lib/services/insentif");
    const tk = await sebagai("timekeeper.demo");
    expect((await jalan(hr, dasbor)).insentif).toBeNull();
    expect((await jalan(gudang, dasbor)).insentif).toBeNull();
    const driver = await id("SELECT id FROM karyawan WHERE status_aktif = 'AKTIF' ORDER BY nama LIMIT 1");
    const sebelum = (await jalan(tk, dasbor)).insentif!;
    await jalan(tk, (k) => catatRitase(k, { tanggal: hari, siteId: sUtara, driverKaryawanId: driver, unit: `UJI-BERANDA-${Date.now() % 100000}`, jumlahRit: 5, jamKerja: 8 }));
    const sesudah = (await jalan(tk, dasbor)).insentif!;
    expect(sesudah.ritHariIni).toBe(sebelum.ritHariIni + 5);
    expect(sesudah.catatanHariIni).toBe(sebelum.catatanHariIni + 1);
    expect(sesudah.dicatatSayaHariIni).toBe(sebelum.dicatatSayaHariIni + 1);
    // Sumber yang sama dengan halaman Insentif: catatan berlaku/koreksi diajukan, awal bulan s/d hari ini.
    const awal = `${hari.slice(0, 8)}01`;
    const daftar = await jalan(tk, (k) => daftarRitase(k, { dari: awal, sampai: hari }));
    const berlaku = daftar.filter((r) => r.status_ritase === "BERLAKU" || r.status_ritase === "KOREKSI_DIAJUKAN");
    expect(sesudah.ritBulan).toBe(berlaku.reduce((a, r) => a + Number(r.jumlah_rit), 0));
    expect(sesudah.catatanBulan).toBe(berlaku.length);
    expect(JSON.stringify(sesudah)).not.toMatch(/rupiah|nilai_insentif|tarif/i);
  });
});
