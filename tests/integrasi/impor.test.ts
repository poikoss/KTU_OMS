// Uji integrasi Impor Data: staging tanpa menyentuh data operasional, validasi & karantina, konfirmasi,
// cegah proses ganda, rollback, hak akses, audit, dan keutuhan berkas asli. Semua data sintetis.
import { createHash } from "node:crypto";
import { Client } from "pg";
import { dbUrl, loadEnv } from "../../scripts/env";
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { tulisXlsx } from "../../src/lib/impor/berkas";
import { keCsv } from "../../src/lib/csv";
import { simpanSite } from "../../src/lib/services/master";
import { barisBatch, batalkanBatch, berkasAsli, daftarBatch, detailBatch, konfirmasiImpor, laporanKesalahan, unggahImpor } from "../../src/lib/services/impor";
import { jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U;
let seri = Date.now() % 1_000_000;
const kode = (awal: string) => `${awal}${++seri}`;
const xlsx = (baris: string[][]) => tulisXlsx([{ nama: "Data", baris }]);
const unggah = (u: U, jenis: string, isi: Buffer, namaFile = "uji.xlsx") => jalan(u, (k) => unggahImpor(k, { jenis, namaFile, isi }));
async function unggahOk(jenis: string, baris: string[][]) {
  const r = await unggah(admin, jenis, xlsx(baris));
  if (!r.ok) throw new Error(r.pesan);
  return r.id;
}
const hitung = async (sql: string, p: unknown[] = []) => Number((await sqlSebagai(admin, sql, p)).rows[0].n);
const baris = (id: string, tab: "pratinjau" | "karantina" | "berhasil" | "gagal") => jalan(admin, (k) => barisBatch(k, id, tab));
const auditTerakhir = async (aksi: string) => (await sqlSebagai(admin, "SELECT * FROM audit_log WHERE aksi = $1 ORDER BY id DESC LIMIT 1", [aksi])).rows[0];

beforeAll(async () => {
  [admin, mgr, gudang] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo"].map(sebagai));
});

describe("Hak akses", () => {
  it("hanya Admin: Manajemen & Karyawan ditolak untuk unggah, daftar, detail, dan konfirmasi", async () => {
    const id = await unggahOk("satuan", [["kode", "nama"], [kode("AK"), "Satuan akses"]]);
    for (const u of [mgr, gudang]) {
      await expect(unggah(u, "satuan", xlsx([["kode", "nama"], ["X", "Y"]]))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => daftarBatch(k))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => detailBatch(k, id))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => konfirmasiImpor(k, id, { yakin: true }))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => berkasAsli(k, id))).rejects.toBeInstanceOf(AksesDitolak);
    }
  });
  it("lapis database: non-Admin tidak bisa membaca atau menulis staging walau lewat SQL langsung", async () => {
    for (const u of [mgr, gudang]) {
      expect((await sqlSebagai(u, "SELECT count(*)::int AS n FROM impor_batch")).rows[0].n).toBe(0);
      expect((await sqlSebagai(u, "UPDATE impor_baris SET status = 'VALID' WHERE status = 'KARANTINA'")).rowCount).toBe(0);
    }
  });
});

describe("Unggah & staging", () => {
  it("berkas valid masuk staging tanpa mengubah data induk; berkas asli & checksum tersimpan utuh", async () => {
    const k1 = kode("ST"), k2 = kode("ST");
    const isi = xlsx([["kode", "nama"], [k1, "Satuan staging satu"], [k2, "Satuan staging dua"]]);
    const sebelum = await hitung("SELECT count(*) AS n FROM satuan");
    const r = await unggah(admin, "satuan", isi, "satuan-contoh.xlsx");
    expect(r.ok).toBe(true);
    const id = (r as { id: string }).id;
    expect(await hitung("SELECT count(*) AS n FROM satuan")).toBe(sebelum);
    const b = await jalan(admin, (k) => detailBatch(k, id));
    expect(b).toMatchObject({ status: "TERVALIDASI", jenis: "satuan", format: "XLSX", nama_file: "satuan-contoh.xlsx", jumlah_baris: 2, jumlah_valid: 2, jumlah_karantina: 0, lembar: "Data" });
    expect(b.sha256).toBe(createHash("sha256").update(isi).digest("hex"));
    const asli = await jalan(admin, (k) => berkasAsli(k, id));
    expect(Buffer.compare(asli.isi, isi)).toBe(0);
    const a = await auditTerakhir("impor.unggah");
    expect(a).toMatchObject({ pengguna_id: admin.id, entitas_id: id, hasil: "BERHASIL" });
    expect(a.sesudah).toMatchObject({ sha256: b.sha256, jumlahBaris: 2, valid: 2, karantina: 0, namaFile: "satuan-contoh.xlsx" });
  });
  it("CSV (titik koma) juga diterima", async () => {
    const r = await unggah(admin, "kategori", Buffer.from(`﻿nama\r\nKategori CSV ${kode("")}\r\n`), "kategori.csv");
    expect(r).toMatchObject({ ok: true });
  });
  it("berkas ditolak utuh (tanpa batch) bila format/struktur salah; penolakan tetap tercatat di audit", async () => {
    const batch = () => hitung("SELECT count(*) AS n FROM impor_batch");
    const awal = await batch();
    const kasus: [string, Buffer, string, RegExp][] = [
      ["satuan", xlsx([["kode"], ["A"]]), "a.xlsx", /Kolom wajib tidak ada: nama/],
      ["satuan", xlsx([["kode", "nama", "harga"], ["A", "B", "1"]]), "a.xlsx", /"harga" tidak dikenal/],
      ["satuan", xlsx([["kode", "nama"]]), "a.xlsx", /Tidak ada baris data/],
      ["satuan", xlsx([]), "a.xlsx", /tidak berisi data/],
      ["satuan", Buffer.from("kode,nama\nA,B\n"), "a.xlsx", /bukan .xlsx/],
      ["satuan", Buffer.from("MZ\x90\x00"), "program.exe", /Hanya berkas/],
      ["satuan", tulisXlsx([{ nama: "Data", baris: [[], ["kode", "nama"], ["A", "B"]] }]), "a.xlsx", /harus di baris 1/],
    ];
    for (const [jenis, isi, nama, pesan] of kasus) {
      const r = await unggah(admin, jenis, isi, nama);
      expect(r.ok).toBe(false);
      expect((r as { pesan: string }).pesan).toMatch(pesan);
    }
    expect(await batch()).toBe(awal);
    const a = await auditTerakhir("impor.tolak");
    expect(a).toMatchObject({ pengguna_id: admin.id, hasil: "DITOLAK" });
    expect(a.sesudah.sha256).toMatch(/^[0-9a-f]{64}$/);
    await expect(unggah(admin, "stok", xlsx([["a"], ["b"]]))).rejects.toBeInstanceOf(Salah);
  });
  it("berkas yang sama persis tidak bisa diunggah dua kali selama batch lamanya aktif; boleh lagi setelah dibatalkan", async () => {
    const isi = xlsx([["kode", "nama"], [kode("SM"), "Satuan sama"]]);
    const r1 = await unggah(admin, "satuan", isi);
    expect(r1.ok).toBe(true);
    const r2 = await unggah(admin, "satuan", isi);
    expect(r2).toMatchObject({ ok: false });
    expect((r2 as { pesan: string }).pesan).toMatch(/sudah diunggah sebagai IMP-/);
    await jalan(admin, (k) => batalkanBatch(k, (r1 as { id: string }).id, "Salah pilih berkas"));
    expect((await unggah(admin, "satuan", isi)).ok).toBe(true);
  });
});

describe("Validasi & karantina", () => {
  it("ganda di berkas, ganda dengan database, kolom wajib kosong, dan rumus → karantina dengan alasan per baris", async () => {
    const ganda = kode("GD");
    const id = await unggahOk("satuan", [
      ["kode", "nama"],
      [ganda, "Ganda pertama"], [ganda.toLowerCase(), "Ganda kedua"],
      ["PCS", "Sudah ada di database"],
      [kode("OK"), ""],
      [kode("OK"), "=HYPERLINK(\"http://contoh.test\",\"klik\")"],
      [kode("OK"), "Satu-satunya yang valid"],
    ]);
    const k = await baris(id, "karantina");
    const alasan = Object.fromEntries(k.baris.map((r) => [r.nomor_baris, (r.kesalahan as string[]).join(" ")]));
    expect(alasan[2]).toMatch(/Ganda dengan baris 3/);
    expect(alasan[3]).toMatch(/Ganda dengan baris 2/);
    expect(alasan[4]).toMatch(/PCS sudah terdaftar/);
    expect(alasan[5]).toMatch(/nama: wajib diisi/);
    expect(alasan[6]).toMatch(/karakter rumus/);
    const v = await baris(id, "pratinjau");
    expect(v.baris.map((r) => r.nomor_baris)).toEqual([7]);
    expect(await jalan(admin, (kk) => detailBatch(kk, id))).toMatchObject({ jumlah_baris: 6, jumlah_valid: 1, jumlah_karantina: 5 });
  });
  it("referensi master tidak ditemukan / nonaktif → karantina", async () => {
    const g = await unggahOk("gudang", [["kode_site", "kode", "nama"], ["TIDAK-ADA", kode("G"), "Gudang tanpa site"], ["UTARA", kode("G"), "Gudang site utara contoh"]]);
    const kg = await baris(g, "karantina");
    expect(kg.baris.map((r) => r.nomor_baris)).toEqual([2]);
    expect((kg.baris[0].kesalahan as string[])[0]).toMatch(/kode_site TIDAK-ADA tidak ditemukan/);
    const b = await unggahOk("barang", [["nama", "satuan", "kategori"], [`Barang ref ${kode("")}`, "ZZZ", "Kategori tak ada"]]);
    const kb = (await baris(b, "karantina")).baris[0].kesalahan as string[];
    expect(kb.join(" ")).toMatch(/satuan ZZZ tidak ditemukan.*kategori "Kategori tak ada" tidak ditemukan/);
  });
  it("barang dengan nama sama (tanpa part number) atau part number + merk sama tidak digabung otomatis", async () => {
    const id = await unggahOk("barang", [["nama", "satuan", "part_number", "merk"], ["filter oli  contoh tipe a", "PCS", "", ""], ["Barang baru", "PCS", "demo-fo-001", "MERK CONTOH"], ["Barang merk lain", "PCS", "DEMO-FO-001", "Merk Lain"]]);
    const alasan = (await baris(id, "karantina")).baris.map((r) => (r.kesalahan as string[]).join(" "));
    expect(alasan).toHaveLength(2);
    expect((await baris(id, "pratinjau")).baris.map((r) => r.nomor_baris)).toEqual([4]); // merk berbeda = barang berbeda (aturan Data Induk)
    expect(alasan[0]).toMatch(/bernama sama sudah ada \(BRG-.*Tidak digabung otomatis/);
    expect(alasan[1]).toMatch(/part number demo-fo-001 merk MERK CONTOH sudah terdaftar sebagai BRG-.*Tidak digabung otomatis/);
  });
  it("laporan kesalahan berisi baris karantina dan nilainya tetap aman dibuka di Excel", async () => {
    const id = await unggahOk("vendor", [["nama", "email"], ["=cmd|' /C calc'!A0", "x@contoh.test"], [`Vendor lap ${kode("")}`, "salah"]]);
    const l = await jalan(admin, (k) => laporanKesalahan(k, id));
    expect(l.baris).toHaveLength(2);
    const csv = keCsv(l.kolom, l.baris);
    expect(csv).toContain("'=cmd");
    expect(csv).not.toMatch(/(^|,)=cmd/m);
    expect((await auditTerakhir("impor.unduh_kesalahan")).entitas_id).toBe(id);
  });
});

describe("Konfirmasi & hasil", () => {
  it("hanya baris valid diterapkan lewat layanan Data Induk; karantina tidak ikut; audit lengkap", async () => {
    const ok1 = kode("IM"), ok2 = kode("IM");
    const id = await unggahOk("satuan", [["kode", "nama"], [ok1, "Satuan impor satu"], ["PCS", "Ganda database"], [ok2, "Satuan impor dua"]]);
    await expect(jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: false }))).rejects.toThrow(/Centang konfirmasi/);
    const h = await jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }));
    expect(h).toEqual({ status: "DIIMPOR", berhasil: 2, gagal: 0, karantina: 1 });
    expect(await hitung("SELECT count(*) AS n FROM satuan WHERE kode = ANY($1)", [[ok1, ok2]])).toBe(2);
    expect(await hitung("SELECT count(*) AS n FROM satuan WHERE nama = 'Ganda database'")).toBe(0);
    const ber = await baris(id, "berhasil");
    expect(ber.baris.map((r) => r.hasil_ref)).toEqual([ok1, ok2]);
    expect((await baris(id, "karantina")).baris).toHaveLength(1);
    expect(await jalan(admin, (k) => detailBatch(k, id))).toMatchObject({ status: "DIIMPOR", jumlah_berhasil: 2, jumlah_gagal: 0 });
    expect((await auditTerakhir("impor.selesai")).sesudah).toMatchObject({ berhasil: 2, gagal: 0, karantina: 1 });
    expect(await hitung("SELECT count(*) AS n FROM audit_log WHERE aksi = 'satuan.buat' AND entitas_id = ANY($1)", [ber.baris.map((r) => r.hasil_id)])).toBe(2);
  });
  it("berantai: satuan & kategori diimpor lalu barang yang memakainya; kode barang dibuat sistem", async () => {
    const sat = kode("SB"), kat = `Kategori impor ${kode("")}`;
    await jalan(admin, async (k) => konfirmasiImpor(k, await unggahOk("satuan", [["kode", "nama"], [sat, "Satuan barang impor"]]), { yakin: true }));
    await jalan(admin, async (k) => konfirmasiImpor(k, await unggahOk("kategori", [["nama"], [kat]]), { yakin: true }));
    const id = await unggahOk("barang", [["nama", "satuan", "kategori", "part_number", "merk", "batas_min", "batas_max"], [`Barang impor ${kode("")}`, sat.toLowerCase(), kat.toUpperCase(), `PN-${kode("")}`, "Merk contoh", "2", "8"]]);
    expect(await jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }))).toMatchObject({ status: "DIIMPOR", berhasil: 1 });
    const r = (await baris(id, "berhasil")).baris[0];
    expect(r.hasil_ref).toMatch(/^BRG-\d{5}$/);
    const bar = (await sqlSebagai(admin, "SELECT b.batas_min, b.batas_max, s.kode, k.nama FROM barang b JOIN satuan s ON s.id = b.satuan_id JOIN kategori k ON k.id = b.kategori_id WHERE b.id = $1", [r.hasil_id])).rows[0];
    expect(bar).toMatchObject({ kode: sat, nama: kat });
    expect(Number(bar.batas_min)).toBe(2);
  });
  it("batch tidak bisa diproses dua kali, termasuk bila dua konfirmasi datang bersamaan", async () => {
    const k1 = kode("DU");
    const id = await unggahOk("site", [["kode", "nama"], [k1, "Site dua kali"]]);
    const hasil = await Promise.allSettled([1, 2].map(() => jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }))));
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    expect(String((hasil.find((h) => h.status === "rejected") as PromiseRejectedResult).reason.message)).toMatch(/hanya bisa diproses sekali/);
    expect(await hitung("SELECT count(*) AS n FROM site WHERE kode = $1", [k1])).toBe(1);
    await expect(jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }))).rejects.toThrow(/hanya bisa diproses sekali/);
    await expect(jalan(admin, (k) => batalkanBatch(k, id, "terlambat"))).rejects.toThrow(/tidak bisa dibatalkan/);
  });
  it("rollback: bila satu baris gagal saat diterapkan, tidak ada satu pun yang tersimpan", async () => {
    const a = kode("RB"), b = kode("RB"), c = kode("RB");
    const id = await unggahOk("site", [["kode", "nama"], [a, "Site rollback A"], [b, "Site rollback B"], [c, "Site rollback C"]]);
    // Data induk berubah setelah unggah: site B dibuat lewat formulir.
    await jalan(admin, (k) => simpanSite(k, null, { kode: b, nama: "Dibuat lewat formulir" }));
    const auditSite = await hitung("SELECT count(*) AS n FROM audit_log WHERE aksi = 'site.buat'");
    const h = await jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }));
    expect(h).toEqual({ status: "GAGAL", berhasil: 0, gagal: 1, karantina: 0 });
    expect(await hitung("SELECT count(*) AS n FROM site WHERE kode = ANY($1)", [[a, c]])).toBe(0);
    expect(await hitung("SELECT count(*) AS n FROM audit_log WHERE aksi = 'site.buat'")).toBe(auditSite);
    const g = await baris(id, "gagal");
    expect(g.baris.map((r) => r.nomor_baris)).toEqual([3]);
    expect((g.baris[0].kesalahan as string[])[0]).toMatch(new RegExp(`kode ${b} sudah terdaftar`));
    expect(await jalan(admin, (k) => detailBatch(k, id))).toMatchObject({ status: "GAGAL", jumlah_berhasil: 0, jumlah_gagal: 1 });
    expect((await auditTerakhir("impor.gagal"))).toMatchObject({ entitas_id: id, hasil: "GAGAL" });
    await expect(jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }))).rejects.toThrow(/hanya bisa diproses sekali/);
  });
  it("rollback juga saat galat terjadi di tengah penerapan (setelah baris lain sempat tersimpan)", async () => {
    const a = kode("RT"), b = kode("RT");
    const id = await unggahOk("site", [["kode", "nama"], [a, "Site tengah A"], [b, "Site tengah B"]]);
    // Pemicu sementara di database UJI: menolak site B saat disisipkan (meniru galat di tengah transaksi).
    loadEnv();
    const owner = new Client({ connectionString: dbUrl("owner", "ktu_oms_test") });
    await owner.connect();
    try {
      await owner.query(`CREATE OR REPLACE FUNCTION uji_tolak_site() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kode = '${b}' THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'uji'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER uji_tolak_site BEFORE INSERT ON site FOR EACH ROW EXECUTE FUNCTION uji_tolak_site();`);
      const h = await jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }));
      expect(h.status).toBe("GAGAL");
      expect(await hitung("SELECT count(*) AS n FROM site WHERE kode = $1", [a])).toBe(0);
    } finally {
      await owner.query("DROP TRIGGER IF EXISTS uji_tolak_site ON site; DROP FUNCTION IF EXISTS uji_tolak_site()");
      await owner.end();
    }
  });
});

describe("Keutuhan", () => {
  it("berkas asli, isi mentah, dan batch yang selesai tidak bisa diubah; tidak ada penghapusan", async () => {
    const id = await unggahOk("kategori", [["nama"], [`Kategori tetap ${kode("")}`]]);
    await expect(sqlSebagai(admin, "UPDATE impor_batch SET file_asli = '\\x00' WHERE id = $1", [id])).rejects.toThrow(/permanen/);
    await expect(sqlSebagai(admin, "UPDATE impor_baris SET mentah = '{}' WHERE batch_id = $1", [id])).rejects.toThrow(/permanen/);
    await expect(sqlSebagai(admin, "DELETE FROM impor_batch WHERE id = $1", [id])).rejects.toThrow(/permission denied/);
    await jalan(admin, (k) => konfirmasiImpor(k, id, { yakin: true }));
    await expect(sqlSebagai(admin, "UPDATE impor_batch SET status = 'TERVALIDASI' WHERE id = $1", [id])).rejects.toThrow(/sudah selesai diproses/);
    await expect(jalan(admin, (k) => detailBatch(k, "bukan-uuid"))).rejects.toBeInstanceOf(Salah);
  });
});

