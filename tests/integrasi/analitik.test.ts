// Uji integrasi Dashboard Laporan (layanan analitik): izin & cakupan, angka sama dengan database,
// tidak ada hitung ganda, saringan benar-benar memengaruhi angka, dan harga hanya untuk pemegang izin.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak } from "../../src/lib/galat";
import { dasborLaporan } from "../../src/lib/services/analitik";
import { bacaSaringan } from "../../src/lib/periode-laporan";
import { catatMutasiManual } from "../../src/lib/services/stok";
import { buatPO, putusRevisiPO } from "../../src/lib/services/pembelian";
import { id, jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, hr: U, beli: U;
let gPusat: string, sPusat: string, sUtara: string, barangA: string, barangLain: string, katA: string, vendor: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const dasbor = (u: U, sp: Record<string, string | undefined> = {}) => jalan(u, (k) => dasborLaporan(k, bacaSaringan({ dari: hari, sampai: hari, ...sp }, hari)));
const tambahIzin = (u: U, ...izin: string[]): U => ({ ...u, grants: [...u.grants, ...izin.map((i) => ({ izin: i, siteId: null, gudangId: null }))] });
const jumlahDeret = (d: Awaited<ReturnType<typeof dasbor>>, k: string) => d.deret.reduce((a, e) => a + Number(e[k] ?? 0), 0);

beforeAll(async () => {
  [admin, mgr, gudang, site, hr, beli] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "hr.demo", "beli.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  sPusat = await id("SELECT id FROM site WHERE kode = 'PUSAT'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  barangA = await id("SELECT id FROM barang WHERE part_number = 'DEMO-FO-001'");
  katA = await id("SELECT kategori_id AS id FROM barang WHERE id = $1", [barangA]);
  barangLain = await id("SELECT id FROM barang WHERE kategori_id IS DISTINCT FROM $1 AND part_number LIKE 'DEMO-%' ORDER BY part_number LIMIT 1", [katA]);
  vendor = await id("SELECT id FROM vendor ORDER BY kode LIMIT 1");
});

describe("Akses & cakupan", () => {
  it("tanpa laporan.lihat ditolak; Admin & Manajemen boleh", async () => {
    for (const u of [gudang, hr]) await expect(dasbor(u)).rejects.toBeInstanceOf(AksesDitolak);
    for (const u of [admin, mgr]) expect((await dasbor(u)).angka.stokMasuk).toBeTypeOf("number");
  });
  it("bagian tanpa izin data dasarnya tidak dihitung (undefined, bukan nol)", async () => {
    const d = await dasbor(tambahIzin(hr, "laporan.lihat"));
    expect(d.boleh).toMatchObject({ stok: false, po: false, sj: false, harga: false, karyawan: true });
    expect(d.angka.stokMasuk).toBeUndefined();
    expect(d.angka.nilaiPembelian).toBeUndefined();
    expect(d.rincian.stokSite).toBeUndefined();
    expect(d.rincian.karyawanSite).toBeDefined();
    expect(d.deret.every((e) => !("stok_masuk" in e) && !("nilai" in e))).toBe(true);
  });
  it("Logistik gudang (diberi laporan.lihat) melihat PO tanpa nilai rupiah", async () => {
    const d = await dasbor(tambahIzin(gudang, "laporan.lihat"));
    expect(d.boleh.po).toBe(true);
    expect(d.boleh.harga).toBe(false);
    expect(d.angka.nilaiPembelian).toBeUndefined();
  });
  it("cakupan: PIC Site Utara (diberi laporan.lihat) hanya melihat aktivitas stok di site-nya", async () => {
    const d = await dasbor(tambahIzin(site, "laporan.lihat"), { dari: "2000-01-01", sampai: "2000-12-31" });
    expect(d.boleh.stok).toBe(true);
    const lebar = await dasbor(tambahIzin(site, "laporan.lihat"), { dari: hari, sampai: hari });
    expect((lebar.rincian.stokSite ?? []).every((x) => x.label === "Site Contoh Utara")).toBe(true);
  });
});

describe("Angka dari database, tanpa hitung ganda", () => {
  it("dua baris barang masuk → stok masuk bertambah tepat 2; total ember = angka ringkasan", async () => {
    const sebelum = await dasbor(admin, { gudang: gPusat });
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Pemasok contoh",
      baris: [{ barangId: barangA, qty: 3 }, { barangId: barangLain, qty: 5 }] }));
    const sesudah = await dasbor(admin, { gudang: gPusat });
    expect(sesudah.angka.stokMasuk).toBe(sebelum.angka.stokMasuk! + 2);
    expect(jumlahDeret(sesudah, "stok_masuk")).toBe(sesudah.angka.stokMasuk);
    const db = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM stok_mutasi WHERE jenis = 'MASUK' AND gudang_id = $1 AND tanggal = $2", [gPusat, hari]);
    expect(sesudah.angka.stokMasuk).toBe(db.rows[0].n);
  });
  it("saringan kategori & site benar-benar memengaruhi angka", async () => {
    const semua = await dasbor(admin);
    const kat = await dasbor(admin, { kategori: katA });
    const dbKat = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM stok_mutasi m JOIN barang b ON b.id = m.barang_id WHERE m.jenis = 'MASUK' AND m.tanggal = $1 AND b.kategori_id = $2", [hari, katA]);
    expect(kat.angka.stokMasuk).toBe(dbKat.rows[0].n);
    expect(kat.angka.stokMasuk!).toBeLessThan(semua.angka.stokMasuk!);
    const utara = await dasbor(admin, { site: sUtara });
    const dbUtara = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM stok_mutasi m JOIN gudang g ON g.id = m.gudang_id WHERE m.jenis = 'MASUK' AND m.tanggal = $1 AND g.site_id = $2", [hari, sUtara]);
    expect(utara.angka.stokMasuk).toBe(dbUtara.rows[0].n);
  });
  it("PO 2 baris: PO terbit +1 dan nilai = subtotal revisi berlaku (sebelum PPN), dijumlahkan sekali", async () => {
    const sebelum = await dasbor(mgr, { site: sPusat });
    const sebelumKat = await dasbor(mgr, { site: sPusat, kategori: katA });
    const po = await jalan(beli, (k) => buatPO(k, { vendorId: vendor, siteTujuanId: sPusat, gudangTujuanId: gPusat, tanggal: hari, ppnNilai: 2_750, biayaTambahan: 0,
      baris: [{ barangId: barangA, deskripsi: "", satuan: "", qty: 2, harga: 10_000, diskonBentuk: null, diskonNilai: 0 },
        { barangId: barangLain, deskripsi: "", satuan: "", qty: 1, harga: 5_000, diskonBentuk: null, diskonNilai: 0 }] }));
    const rev0 = await id("SELECT id FROM po_revisi WHERE po_id = $1 AND revisi_no = 0", [po]);
    await jalan(mgr, (k) => putusRevisiPO(k, rev0, "SETUJUI", null));
    const sesudah = await dasbor(mgr, { site: sPusat });
    expect(sesudah.angka.poTerbit).toBe(sebelum.angka.poTerbit! + 1);
    expect(sesudah.angka.nilaiPembelian).toBe(sebelum.angka.nilaiPembelian! + 25_000);
    expect(jumlahDeret(sesudah, "nilai")).toBe(sesudah.angka.nilaiPembelian);
    // Saringan kategori: hanya baris kategori itu yang dijumlahkan.
    const sesudahKat = await dasbor(mgr, { site: sPusat, kategori: katA });
    expect(sesudahKat.angka.nilaiPembelian).toBe(sebelumKat.angka.nilaiPembelian! + 20_000);
    // Status PO dalam periode: total sama dengan jumlah PO bertanggal hari ini (satu baris per PO).
    const db = await sqlSebagai(mgr, "SELECT count(*)::int AS n FROM po WHERE tanggal = $1 AND site_tujuan_id = $2", [hari, sPusat]);
    expect((sesudah.rincian.poStatus ?? []).reduce((a, x) => a + x.nilai, 0)).toBe(db.rows[0].n);
  });
  it("periode tanpa catatan: hitungan 0 dan median kosong (null), bukan 0", async () => {
    const d = await dasbor(admin, { dari: "2000-01-01", sampai: "2000-01-31", banding: "tidak" });
    expect(d.angka.poTerbit).toBe(0);
    expect(d.angka.medianPrKePo).toBeNull();
    expect(d.angka.medianJamKirim).toBeNull();
    expect(d.angkaBanding).toBeNull();
    expect(d.awal.stok! > "2000-01-31").toBe(true);
  });
  it("pembanding memakai definisi yang sama: periode yang sama sebagai pembanding menghasilkan angka identik", async () => {
    const kemarin = new Date(Date.parse(`${hari}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const a = await dasbor(admin, { dari: kemarin, sampai: kemarin, banding: "tidak" });
    const b = await dasbor(admin, { dari: hari, sampai: hari });
    expect(b.banding).toEqual({ dari: kemarin, sampai: kemarin });
    expect(b.angkaBanding).toEqual(a.angka);
  });
});
