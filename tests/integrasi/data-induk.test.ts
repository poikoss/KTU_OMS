// Uji integrasi data induk: otorisasi di server, validasi, penonaktifan yang aman,
// kode permanen, larangan hapus, dan jejak audit. Semua data sintetis.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak } from "../../src/lib/galat";
import {
  aturAktifBarang, aturAktifGudang, aturAktifKategori, aturAktifSatuan, aturAktifSite, aturAktifVendor, daftarBarang, daftarVendor,
  detailBarang, pilihan, pilihanBarang, pilihanVendor, simpanBarang, simpanGudang, simpanKategori, simpanSatuan, simpanSite, simpanVendor, tambahKodeLama,
} from "../../src/lib/services/master";
import { buatPO } from "../../src/lib/services/pembelian";
import { id, jalan, sebagai, sqlSebagai, type U, baca } from "../bantu";

let admin: U, mgr: U, gudang: U, beli: U;
let gPusat: string, sUtara: string, barangA: string, satPcs: string, satLtr: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const unik = Date.now().toString(36).toUpperCase();
const auditAda = async (aksi: string, entitasId: string) =>
  (await sqlSebagai(admin, "SELECT alasan FROM audit_log WHERE aksi = $1 AND entitas_id = $2 AND hasil = 'BERHASIL' ORDER BY id DESC LIMIT 1", [aksi, entitasId])).rows[0];

beforeAll(async () => {
  [admin, mgr, gudang, beli] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "beli.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  barangA = await id("SELECT id FROM barang WHERE part_number = 'DEMO-FO-001'");
  satPcs = await id("SELECT id FROM satuan WHERE kode = 'PCS'");
  satLtr = await id("SELECT id FROM satuan WHERE kode = 'LTR'");
});

describe("Barang", () => {
  let baru: string;
  it("Admin menambah barang: kode otomatis, tercatat di audit, muncul di pilihan transaksi", async () => {
    baru = await jalan(admin, (k) => simpanBarang(k, null, { nama: `Baut contoh ${unik}`, partNumber: `DEMO-BT-${unik}`, merk: "Contoh", satuanId: satPcs, batasMin: 2, batasMax: 10 }));
    const b = await jalan(admin, (k) => detailBarang(k, baru));
    expect(b.kode).toMatch(/^BRG-\d{5}$/);
    expect(await auditAda("barang.buat", baru)).toBeDefined();
    expect((await jalan(gudang, pilihanBarang)).some((x) => x.id === baru)).toBe(true);
  });

  it("hanya pemegang master.kelola yang boleh menambah/mengubah; Manajemen & petugas gudang ditolak di server", async () => {
    for (const u of [mgr, gudang]) {
      await expect(jalan(u, (k) => simpanBarang(k, null, { nama: "Tidak boleh", satuanId: satPcs }))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => aturAktifBarang(k, baru, false, "uji"))).rejects.toBeInstanceOf(AksesDitolak);
    }
    // ...tetapi boleh melihat daftar (master.lihat)
    expect((await jalan(mgr, (k) => daftarBarang(k, { cari: unik }))).total).toBe(1);
  });

  it("validasi: part number + merk kembar, batas min > maks, angka negatif", async () => {
    await expect(jalan(admin, (k) => simpanBarang(k, null, { nama: "Kembar", partNumber: `demo-bt-${unik}`, merk: "contoh", satuanId: satPcs }))).rejects.toThrow(/sudah terdaftar/);
    await expect(jalan(admin, (k) => simpanBarang(k, null, { nama: "Batas", satuanId: satPcs, batasMin: 10, batasMax: 5 }))).rejects.toThrow(/minimum/);
    await expect(jalan(admin, (k) => simpanBarang(k, null, { nama: "Negatif", satuanId: satPcs, batasRop: -1 }))).rejects.toThrow(/0 atau lebih/);
  });

  it("satuan barang yang sudah bertransaksi tidak bisa diganti; barang baru masih bisa", async () => {
    const a = (await baca("SELECT nama, part_number, merk, satuan_id FROM barang WHERE id = $1", [barangA])).rows[0];
    const lain = a.satuan_id === satPcs ? satLtr : satPcs;
    await expect(jalan(admin, (k) => simpanBarang(k, barangA, { nama: a.nama, partNumber: a.part_number, merk: a.merk, satuanId: lain }))).rejects.toThrow(/Satuan tidak bisa diganti/);
    await jalan(admin, (k) => simpanBarang(k, baru, { nama: `Baut contoh ${unik}`, partNumber: `DEMO-BT-${unik}`, merk: "Contoh", satuanId: satLtr }));
    expect(await auditAda("barang.ubah", baru)).toBeDefined();
  });

  it("barang yang masih punya sisa stok tidak bisa dinonaktifkan", async () => {
    await expect(jalan(admin, (k) => aturAktifBarang(k, barangA, false, "Tidak dipakai lagi"))).rejects.toThrow(/sisa stok/);
  });

  it("menonaktifkan butuh alasan; barang nonaktif hilang dari pilihan transaksi tetapi tetap ada", async () => {
    await expect(jalan(admin, (k) => aturAktifBarang(k, baru, false, ""))).rejects.toThrow(/Alasan/);
    await jalan(admin, (k) => aturAktifBarang(k, baru, false, "Diganti tipe lain (contoh)"));
    expect((await auditAda("barang.nonaktifkan", baru)).alasan).toBe("Diganti tipe lain (contoh)");
    expect((await jalan(gudang, pilihanBarang)).some((x) => x.id === baru)).toBe(false);
    expect((await jalan(admin, (k) => daftarBarang(k, { cari: unik, status: "NONAKTIF" }))).total).toBe(1);
    await jalan(admin, (k) => aturAktifBarang(k, baru, true, "Dipakai lagi (contoh)"));
  });

  it("kode lama tidak boleh dipetakan ganda", async () => {
    await jalan(admin, (k) => tambahKodeLama(k, baru, `KL-${unik}`, "Sheet contoh"));
    await expect(jalan(admin, (k) => tambahKodeLama(k, barangA, `KL-${unik}`, "Sheet contoh"))).rejects.toThrow(/sudah dipetakan/);
  });

  it("halaman: 25 per halaman, total tetap benar di halaman kosong, nomor halaman aneh dianggap 1", async () => {
    const n = (await baca("SELECT count(*)::int AS n FROM barang")).rows[0].n;
    const h1 = await jalan(admin, (k) => daftarBarang(k, { status: "" }));
    expect(h1.total).toBe(n); expect(h1.baris.length).toBe(Math.min(n, 25));
    const h9 = await jalan(admin, (k) => daftarBarang(k, { status: "", hal: 9 }));
    expect(h9.baris).toHaveLength(0); expect(h9.total).toBe(n);
    expect((await jalan(admin, (k) => daftarBarang(k, { hal: Number("abc") }))).hal).toBe(1);
  });
});

describe("Site, gudang, satuan, kategori", () => {
  it("site: kode dibakukan huruf besar, kode berspasi ditolak, site yang masih punya gudang aktif tidak bisa dinonaktifkan", async () => {
    const s = await jalan(admin, (k) => simpanSite(k, null, { kode: `uji-${unik}`.slice(0, 20).toLowerCase(), nama: "Site Uji Contoh" }));
    expect((await baca("SELECT kode FROM site WHERE id = $1", [s])).rows[0].kode).toBe(`UJI-${unik}`.slice(0, 20));
    await expect(jalan(admin, (k) => simpanSite(k, null, { kode: "A B", nama: "x" }))).rejects.toThrow(/tanpa spasi/);
    await expect(jalan(admin, (k) => aturAktifSite(k, sUtara, false, "uji"))).rejects.toThrow(/gudang aktif/);
    await jalan(admin, (k) => aturAktifSite(k, s, false, "Proyek selesai (contoh)"));
    expect((await jalan(admin, pilihan)).site.some((x: { id: string }) => x.id === s)).toBe(false);
    await expect(jalan(admin, (k) => simpanGudang(k, null, { siteId: s, kode: `G-${unik}`, nama: "Gudang di site nonaktif" }))).rejects.toThrow(/nonaktif/);
  });

  it("gudang: tidak bisa dinonaktifkan selama ada sisa stok; site gudang bersejarah tidak bisa dipindah, gudang baru bisa", async () => {
    await expect(jalan(admin, (k) => aturAktifGudang(k, gPusat, false, "uji"))).rejects.toThrow(/sisa stok/);
    const pusat = (await baca("SELECT nama FROM gudang WHERE id = $1", [gPusat])).rows[0].nama;
    await expect(jalan(admin, (k) => simpanGudang(k, gPusat, { siteId: sUtara, nama: pusat }))).rejects.toThrow(/tidak bisa dipindah/);
    const g = await jalan(admin, (k) => simpanGudang(k, null, { siteId: sUtara, kode: `GU-${unik}`, nama: "Gudang Uji Contoh" }));
    const sPusat = await id("SELECT id FROM site WHERE kode = 'PUSAT'");
    await jalan(admin, (k) => simpanGudang(k, g, { siteId: sPusat, nama: "Gudang Uji Contoh (pindah)" }));
    await jalan(admin, (k) => aturAktifGudang(k, g, false, "Tidak dipakai (contoh)"));
    expect(await auditAda("gudang.nonaktifkan", g)).toBeDefined();
  });

  it("satuan yang dipakai barang aktif tidak bisa dinonaktifkan; satuan nonaktif tidak bisa dipakai barang baru", async () => {
    await expect(jalan(admin, (k) => aturAktifSatuan(k, satPcs, false, "uji"))).rejects.toThrow(/barang aktif/);
    const s = await jalan(admin, (k) => simpanSatuan(k, null, { kode: `S${unik}`.slice(0, 20), nama: "Satuan uji" }));
    await jalan(admin, (k) => aturAktifSatuan(k, s, false, "Salah input (contoh)"));
    expect((await jalan(admin, pilihan)).satuan.some((x: { id: string }) => x.id === s)).toBe(false);
    await expect(jalan(admin, (k) => simpanBarang(k, null, { nama: "Pakai satuan nonaktif", satuanId: s }))).rejects.toThrow(/nonaktif/);
  });

  it("kategori: nama kembar (beda huruf besar/kecil) ditolak; boleh dinonaktifkan dengan alasan", async () => {
    const kt = await jalan(admin, (k) => simpanKategori(k, null, { nama: `Kategori Uji ${unik}` }));
    await expect(jalan(admin, (k) => simpanKategori(k, null, { nama: `kategori uji ${unik.toLowerCase()}` }))).rejects.toThrow(/sudah ada/);
    await jalan(admin, (k) => aturAktifKategori(k, kt, false, "Digabung (contoh)"));
    expect((await auditAda("kategori.nonaktifkan", kt)).alasan).toBe("Digabung (contoh)");
  });
});

describe("Vendor", () => {
  let v: string;
  it("Purchasing menambah vendor dengan detail kontak; nama kembar & email salah ditolak", async () => {
    v = await jalan(beli, (k) => simpanVendor(k, null, { nama: `Vendor Uji ${unik}`, kontak: "Sales contoh", telepon: "0812-0000-0000", email: "sales@contoh.test" }));
    expect((await baca("SELECT kode, telepon FROM vendor WHERE id = $1", [v])).rows[0]).toMatchObject({ telepon: "0812-0000-0000" });
    await expect(jalan(beli, (k) => simpanVendor(k, null, { nama: `vendor uji ${unik.toLowerCase()}` }))).rejects.toThrow(/sudah terdaftar/);
    await expect(jalan(beli, (k) => simpanVendor(k, null, { nama: `Lain ${unik}`, email: "bukan-email" }))).rejects.toThrow(/email/);
  });

  it("vendor bersifat L3: petugas gudang tidak bisa melihat atau menambah; Manajemen hanya melihat", async () => {
    await expect(jalan(gudang, (k) => daftarVendor(k))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(gudang, (k) => simpanVendor(k, null, { nama: "x" }))).rejects.toBeInstanceOf(AksesDitolak);
    expect((await jalan(mgr, (k) => daftarVendor(k, { cari: unik }))).total).toBe(1);
    await expect(jalan(mgr, (k) => simpanVendor(k, v, { nama: "Ubah" }))).rejects.toBeInstanceOf(AksesDitolak);
  });

  it("vendor dengan PO terbuka tidak bisa dinonaktifkan; setelah nonaktif hilang dari pilihan PO", async () => {
    await jalan(beli, (k) => buatPO(k, { vendorId: v, siteTujuanId: sUtara, tanggal: hari, ppnNilai: 0, biayaTambahan: 0,
      baris: [{ barangId: barangA, deskripsi: "", satuan: "", qty: 1, harga: 1000, diskonBentuk: null, diskonNilai: 0 }] }));
    await expect(jalan(beli, (k) => aturAktifVendor(k, v, false, "uji"))).rejects.toThrow(/PO terbuka/);
    const v2 = await jalan(beli, (k) => simpanVendor(k, null, { nama: `Vendor Lama ${unik}` }));
    await jalan(beli, (k) => aturAktifVendor(k, v2, false, "Tidak aktif lagi (contoh)"));
    expect((await jalan(beli, pilihanVendor)).some((x) => x.id === v2)).toBe(false);
  });
});

describe("Pengaman di database", () => {
  it("data induk tidak bisa dihapus lewat akun aplikasi, kode permanen tidak bisa diubah", async () => {
    for (const t of ["barang", "site", "gudang", "satuan", "kategori", "vendor"]) await expect(sqlSebagai(admin, `DELETE FROM ${t} WHERE false`)).rejects.toThrow();
    for (const t of ["barang", "site", "gudang", "satuan", "vendor"]) await expect(sqlSebagai(admin, `UPDATE ${t} SET kode = kode || 'X' WHERE true`)).rejects.toThrow(/permanen/);
  });
});
