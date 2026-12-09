// Uji integrasi Laporan & ekspor: izin, cakupan, kebenaran angka terhadap database, penyaringan harga, validasi, audit.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { susunLaporan } from "../../src/lib/services/laporan";
import { catatMutasiManual } from "../../src/lib/services/stok";
import { simpanBarang } from "../../src/lib/services/master";
import { buatSJ, kirimSJ, terimaSJ, detailSJ } from "../../src/lib/services/distribusi";
import { id, jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, hr: U;
let gPusat: string, gUtara: string, sUtara: string, barangA: string, satPcs: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const lap = (u: U, jenis: string, sp: Record<string, string | undefined> = {}, mode: "layar" | "ekspor" = "layar") => jalan(u, (k) => susunLaporan(k, jenis, sp, mode));
const tambahIzin = (u: U, ...izin: string[]): U => ({ ...u, grants: [...u.grants, ...izin.map((i) => ({ izin: i, siteId: null, gudangId: null }))] });

beforeAll(async () => {
  [admin, mgr, gudang, site, hr] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "hr.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  gUtara = await id("SELECT id FROM gudang WHERE kode = 'GDG-UTARA'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  barangA = await id("SELECT id FROM barang WHERE part_number = 'DEMO-FO-001'");
  satPcs = await id("SELECT id FROM satuan WHERE kode = 'PCS'");
});

describe("Akses", () => {
  it("tanpa laporan.lihat (Karyawan) ditolak; Manajemen & Admin boleh melihat", async () => {
    for (const u of [gudang, hr]) await expect(lap(u, "posisi-stok")).rejects.toBeInstanceOf(AksesDitolak);
    for (const u of [admin, mgr]) expect((await lap(u, "posisi-stok")).baris.length).toBeGreaterThan(0);
  });
  it("ekspor butuh izin `ekspor`: Manajemen ditolak, Admin boleh, dan ekspor tercatat di audit", async () => {
    await expect(lap(mgr, "posisi-stok", {}, "ekspor")).rejects.toBeInstanceOf(AksesDitolak);
    const h = await lap(admin, "posisi-stok", {}, "ekspor");
    const a = await sqlSebagai(admin, "SELECT sesudah FROM audit_log WHERE aksi = 'ekspor.posisi-stok' AND pengguna_id = $1 ORDER BY id DESC LIMIT 1", [admin.id]);
    expect(a.rows[0].sesudah.jumlahBaris).toBe(h.baris.length);
  });
  it("ekspor riwayat stok (dari halaman Riwayat) juga butuh izin `ekspor`", async () => {
    await expect(lap(gudang, "mutasi", {}, "ekspor")).rejects.toBeInstanceOf(AksesDitolak);
    expect((await lap(admin, "mutasi", { gudang: gPusat }, "ekspor")).baris.every((b) => b.gudang === "Gudang Pusat")).toBe(true);
  });
  it("laporan tanpa izin data dasarnya ditolak walau memegang laporan.lihat", async () => {
    await expect(lap(tambahIzin(hr, "laporan.lihat"), "pembelian")).rejects.toBeInstanceOf(AksesDitolak);
    await expect(lap(tambahIzin(hr, "laporan.lihat"), "selisih")).rejects.toBeInstanceOf(AksesDitolak);
  });
  it("cakupan: PIC Site Utara (diberi laporan.lihat) hanya melihat stok gudang di site-nya", async () => {
    const h = await lap(tambahIzin(site, "laporan.lihat"), "posisi-stok");
    expect(h.baris.length).toBeGreaterThan(0);
    expect(new Set(h.baris.map((b) => b.gudang))).toEqual(new Set(["Gudang Site Utara"]));
  });
});

describe("Angka dari database", () => {
  it("mutasi stok: masuk & saldo akhir bertambah tepat sejumlah transaksi baru", async () => {
    const cari = async () => (await lap(admin, "mutasi-stok", { dari: hari, sampai: hari, gudang: gPusat })).baris.find((b) => b.barang === "Filter oli contoh tipe A");
    const sebelum = await cari();
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Pemasok contoh", baris: [{ barangId: barangA, qty: 4 }] }));
    const sesudah = await cari();
    expect(Number(sesudah!.masuk)).toBe(Number(sebelum?.masuk ?? 0) + 4);
    expect(Number(sesudah!.transaksi)).toBe(Number(sebelum?.transaksi ?? 0) + 1);
    const ledger = await sqlSebagai(admin, "SELECT sum(qty) AS s FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2 AND tanggal <= $3", [gPusat, barangA, hari]);
    expect(Number(sesudah!.saldo_akhir)).toBe(Number(ledger.rows[0].s));
  });
  it("saldo awal tanpa catatan sebelumnya tetap kosong, tidak dianggap nol", async () => {
    const b = await jalan(admin, (k) => simpanBarang(k, null, { nama: `Barang laporan uji ${Date.now()}`, satuanId: satPcs }));
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Contoh", baris: [{ barangId: b, qty: 3 }] }));
    const kode = (await sqlSebagai(admin, "SELECT kode FROM barang WHERE id = $1", [b])).rows[0].kode;
    const r = (await lap(admin, "mutasi-stok", { dari: hari, sampai: hari })).baris.find((x) => x.kode === kode);
    expect(r?.saldo_awal).toBeNull();
    expect(Number(r?.saldo_akhir)).toBe(3);
  });
  it("selisih: surat jalan yang diterima kurang muncul dengan tanda KURANG_DITERIMA", async () => {
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara, penerimaNama: "Penerima contoh", baris: [{ barangId: barangA, qty: 2 }] }));
    await jalan(gudang, (k) => kirimSJ(k, sj));
    const d = await jalan(site, (k) => detailSJ(k, sj));
    await jalan(site, (k) => terimaSJ(k, sj, { catatan: "Satu rusak (contoh)", baris: [{ barisId: d.baris[0].id, qtyTerima: 1 }] }));
    const r = (await lap(admin, "selisih", { dari: hari, sampai: hari })).baris.find((x) => x.dokumen === d.nomor);
    expect(r).toMatchObject({ sumber: "Surat jalan", tanda: "KURANG_DITERIMA" });
    expect(Number(r!.qty_dokumen)).toBe(2); expect(Number(r!.qty_aktual)).toBe(1);
    const s = (await lap(admin, "surat-jalan", { dari: hari, sampai: hari, status: "DITERIMA" })).baris.find((x) => x.nomor === d.nomor);
    expect(Number(s!.baris_selisih)).toBe(1);
  });
  it("harga hanya untuk pemegang harga.lihat: kolom & nilainya dibuang di server", async () => {
    expect((await lap(mgr, "pembelian", { dari: "2026-01-01", sampai: hari })).kolom.some((k) => k.kunci === "total")).toBe(true);
    const tanpa = await lap(tambahIzin(gudang, "laporan.lihat"), "pembelian", { dari: "2026-01-01", sampai: hari });
    expect(tanpa.kolom.some((k) => k.kunci === "total")).toBe(false);
    expect(tanpa.baris.every((b) => !("total" in b))).toBe(true);
  });
});

describe("Validasi saringan", () => {
  it("tanggal terbalik, terlalu panjang, tanggal mustahil, id tidak sah, status & jenis tidak dikenal → pesan jelas", async () => {
    await expect(lap(admin, "surat-jalan", { dari: hari, sampai: "2020-01-01" })).rejects.toThrow(/lebih akhir/);
    await expect(lap(admin, "surat-jalan", { dari: "2020-01-01", sampai: hari })).rejects.toThrow(/366 hari/);
    await expect(lap(admin, "surat-jalan", { dari: "2026-02-30" })).rejects.toBeInstanceOf(Salah);
    await expect(lap(admin, "mutasi-stok", { gudang: "x' OR 1=1" })).rejects.toThrow(/tidak sah/);
    await expect(lap(admin, "pembelian", { status: "APA" })).rejects.toThrow(/status/);
    await expect(lap(admin, "tidak-ada")).rejects.toThrow(/tidak dikenal/);
  });
  it("tanpa data → daftar kosong, bukan galat", async () => {
    const h = await lap(admin, "surat-jalan", { dari: "2026-01-01", sampai: "2026-01-02" });
    expect(h.baris).toEqual([]); expect(h.terpotong).toBe(false);
  });
  it("gudang di luar cakupan tidak bocor: PIC Utara meminta Gudang Pusat → kosong", async () => {
    const h = await lap(tambahIzin(site, "laporan.lihat"), "posisi-stok", { gudang: gPusat });
    expect(h.baris).toEqual([]);
    expect((await lap(tambahIzin(site, "laporan.lihat"), "posisi-stok", { gudang: gUtara })).baris.length).toBeGreaterThan(0);
  });
});
