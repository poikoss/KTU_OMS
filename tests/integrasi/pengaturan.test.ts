// Uji integrasi halaman Pengaturan: akses per peran, validasi server, efek nyata pada transaksi,
// jejak audit (sebelum/sesudah + identitas), dan lapis RLS di database.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { punya } from "../../src/lib/izin";
import { daftarPengaturan, ubahArahan, ubahPengaturan, nilaiPengaturan, type InputPengaturan } from "../../src/lib/services/pengaturan";
import { catatMutasiManual } from "../../src/lib/services/stok";
import { simpanBarang } from "../../src/lib/services/master";
import { id, jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U, hr: U, gPusat: string, satPcs: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const tambahIzin = (u: U, ...izin: string[]): U => ({ ...u, grants: [...u.grants, ...izin.map((i) => ({ izin: i, siteId: null, gudangId: null }))] });
const versi = async (kunci: string) => (await sqlSebagai(admin, "SELECT (extract(epoch FROM diubah_pada) * 1000000)::bigint::text AS v FROM pengaturan WHERE kunci = $1", [kunci])).rows[0].v as string;
const isi = async (kunci: string, pilihan: string, lain: Partial<InputPengaturan> = {}): Promise<InputPengaturan> =>
  ({ pilihan, rujukanKeputusan: "Notulen rapat contoh 07", alasan: "Uji integrasi pengaturan", yakin: true, versi: await versi(kunci), ...lain });
const ubah = async (u: U, kunci: string, pilihan: string, lain: Partial<InputPengaturan> = {}) => jalan(u, async (k) => ubahPengaturan(k, kunci, await isi(kunci, pilihan, lain)));

beforeAll(async () => {
  [admin, mgr, gudang, hr] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "hr.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  satPcs = await id("SELECT id FROM satuan WHERE kode = 'PCS'");
});

describe("Akses", () => {
  it("Admin melihat & boleh mengubah; Manajemen hanya melihat", async () => {
    const a = await jalan(admin, (k) => daftarPengaturan(k));
    expect(a.bolehUbah).toBe(true);
    expect(a.pengaturan.map((p) => p.kunci)).toEqual(["stok_negatif", "penerimaan_po_masuk_stok", "batas_koreksi_ritase", "koreksi_ritase_periode"]);
    const m = await jalan(mgr, (k) => daftarPengaturan(k));
    expect(m.bolehUbah).toBe(false);
    await expect(ubah(mgr, "stok_negatif", "TOLAK")).rejects.toBeInstanceOf(AksesDitolak);
  });
  it("Karyawan ditolak, termasuk bila izinnya diselipkan lewat peran fungsional", async () => {
    for (const u of [gudang, hr, tambahIzin(gudang, "konfigurasi.lihat", "konfigurasi.kelola")]) {
      await expect(jalan(u, (k) => daftarPengaturan(k))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(ubah(u, "stok_negatif", "TOLAK")).rejects.toBeInstanceOf(AksesDitolak);
    }
    expect(punya(tambahIzin(gudang, "konfigurasi.lihat"), "konfigurasi.lihat")).toBe(false);
  });
  it("penolakan akses tercatat di jejak audit", async () => {
    await expect(jalan(hr, (k) => daftarPengaturan(k))).rejects.toBeInstanceOf(AksesDitolak);
    const r = await sqlSebagai(admin, "SELECT aksi FROM audit_log WHERE pengguna_id = $1 ORDER BY id DESC LIMIT 1", [hr.id]);
    expect(r.rows[0].aksi).toBe("akses.ditolak");
  });
  it("tampilan tidak membocorkan nilai pengaturan lain/rahasia", async () => {
    const a = await jalan(mgr, (k) => daftarPengaturan(k));
    expect(JSON.stringify(a)).not.toMatch(/password|secret|token|hash/i);
  });
});

describe("Validasi server", () => {
  it("menolak pilihan, dasar keputusan, alasan, konfirmasi, dan kunci yang tidak sah", async () => {
    await expect(ubah(admin, "stok_negatif", "HAPUS_SEMUA")).rejects.toThrow(/Pilihan tidak sah/);
    await expect(ubah(admin, "stok_negatif", "TOLAK", { rujukanKeputusan: " " })).rejects.toThrow(/dasar keputusan/);
    await expect(ubah(admin, "stok_negatif", "TOLAK", { rujukanKeputusan: "x".repeat(201) })).rejects.toThrow(/terlalu panjang/);
    await expect(ubah(admin, "stok_negatif", "TOLAK", { alasan: "pendek" })).rejects.toThrow(/minimal 10/);
    await expect(ubah(admin, "stok_negatif", "TOLAK", { yakin: false })).rejects.toThrow(/Centang konfirmasi/);
    for (const kunci of ["arahan_manajemen", "tidak_ada", "stok_negatif' OR '1'='1"]) {
      await expect(jalan(admin, (k) => ubahPengaturan(k, kunci, { pilihan: "TOLAK", rujukanKeputusan: "Memo 1", alasan: "uji kunci lain", yakin: true, versi: "" }))).rejects.toBeInstanceOf(Salah);
    }
  });
  it("versi lama ditolak agar tidak menimpa perubahan orang lain", async () => {
    const lama = await isi("penerimaan_po_masuk_stok", "TIDAK");
    await ubah(admin, "penerimaan_po_masuk_stok", "TIDAK", { rujukanKeputusan: "Memo versi A" });
    await expect(jalan(admin, (k) => ubahPengaturan(k, "penerimaan_po_masuk_stok", { ...lama, rujukanKeputusan: "Memo versi B" }))).rejects.toThrow(/diubah pengguna lain/);
  });
  it("menyimpan nilai yang sama tanpa perubahan apa pun ditolak", async () => {
    await expect(ubah(admin, "penerimaan_po_masuk_stok", "TIDAK", { rujukanKeputusan: "Memo versi A" })).rejects.toThrow(/Tidak ada perubahan/);
  });
});

describe("Perubahan berlaku & tercatat", () => {
  it("stok_negatif IZINKAN → barang keluar melebihi stok tercatat; TOLAK → ditolak lagi", async () => {
    const b = await jalan(admin, (k) => simpanBarang(k, null, { nama: `Barang uji pengaturan ${Date.now()}`, satuanId: satPcs }));
    const keluar = () => jalan(gudang, (k) => catatMutasiManual(k, { jenis: "KELUAR", gudangId: gPusat, tanggal: hari, pihak: "Contoh", baris: [{ barangId: b, qty: 2 }] }));
    await expect(keluar()).rejects.toThrow(/tidak cukup/);
    await ubah(admin, "stok_negatif", "IZINKAN");
    try {
      await keluar();
      expect(await jalan(admin, (k) => nilaiPengaturan(k.db, "stok_negatif"))).toEqual({ mode: "IZINKAN" });
    } finally {
      await ubah(admin, "stok_negatif", "TOLAK", { rujukanKeputusan: "Notulen rapat contoh 08" });
      // Kembalikan saldo uji ke nol agar tidak memengaruhi uji lain.
      await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Contoh", baris: [{ barangId: b, qty: 2 }] }));
    }
    await expect(keluar()).rejects.toThrow(/tidak cukup/);
  });
  it("audit mencatat nilai sebelum/sesudah, dasar keputusan, alasan, dan identitas Admin", async () => {
    const r = await sqlSebagai(admin, `SELECT * FROM audit_log WHERE aksi = 'pengaturan.ubah' AND entitas_id = 'stok_negatif' ORDER BY id DESC LIMIT 2`);
    const [akhir, sebelumnya] = r.rows;
    expect(akhir).toMatchObject({ pengguna_id: admin.id, login_id: "admin.demo", entitas: "pengaturan", alasan: "Uji integrasi pengaturan" });
    expect(akhir.sebelum.nilai).toEqual({ mode: "IZINKAN" });
    expect(akhir.sesudah).toEqual({ nilai: { mode: "TOLAK" }, status: "DIKONFIRMASI", rujukan_keputusan: "Notulen rapat contoh 08" });
    expect(sebelumnya.sesudah.nilai).toEqual({ mode: "IZINKAN" });
    const s = await sqlSebagai(admin, "SELECT status, rujukan_keputusan, diubah_oleh FROM pengaturan WHERE kunci = 'stok_negatif'");
    expect(s.rows[0]).toEqual({ status: "DIKONFIRMASI", rujukan_keputusan: "Notulen rapat contoh 08", diubah_oleh: admin.id });
  });
  it("audit pengaturan tidak bisa diubah atau dihapus", async () => {
    await expect(sqlSebagai(admin, "UPDATE audit_log SET alasan = 'x' WHERE aksi = 'pengaturan.ubah'")).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM audit_log WHERE aksi = 'pengaturan.ubah'")).rejects.toThrow();
  });
});

describe("Lapis database (RLS & constraint)", () => {
  it("UPDATE langsung oleh Manajemen/Karyawan tidak mengubah apa pun", async () => {
    for (const u of [mgr, gudang]) {
      const r = await sqlSebagai(u, "UPDATE pengaturan SET nilai = '{\"mode\":\"IZINKAN\"}', diubah_oleh = $1 WHERE kunci = 'stok_negatif'", [u.id]);
      expect(r.rowCount).toBe(0);
    }
    expect(await jalan(admin, (k) => nilaiPengaturan(k.db, "stok_negatif"))).toEqual({ mode: "TOLAK" });
  });
  it("aplikasi tidak bisa membuat atau menghapus pengaturan, termasuk sebagai Admin", async () => {
    await expect(sqlSebagai(admin, "INSERT INTO pengaturan (kunci, nilai) VALUES ('baru_asumsi', '{}')")).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM pengaturan WHERE kunci = 'stok_negatif'")).rejects.toThrow();
  });
  it("status DIKONFIRMASI tanpa dasar keputusan ditolak database; pengubah harus pengguna aktif", async () => {
    await expect(sqlSebagai(admin, "UPDATE pengaturan SET rujukan_keputusan = NULL, diubah_oleh = $1 WHERE kunci = 'stok_negatif'", [admin.id])).rejects.toThrow(/pengaturan_keputusan_wajib/);
    await expect(sqlSebagai(admin, "UPDATE pengaturan SET diubah_oleh = $1 WHERE kunci = 'stok_negatif'", [mgr.id])).rejects.toThrow(/row-level security/);
  });
  it("arahan manajemen tetap bisa diubah Manajemen (fungsi lama terjaga)", async () => {
    await jalan(mgr, (k) => ubahArahan(k, "Arahan contoh dari uji pengaturan."));
    expect(await jalan(mgr, (k) => nilaiPengaturan(k.db, "arahan_manajemen"))).toEqual({ teks: "Arahan contoh dari uji pengaturan." });
  });
});
