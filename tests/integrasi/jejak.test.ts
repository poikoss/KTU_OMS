// Uji integrasi Jejak Audit: akses, saringan, halaman, detail, penyamaran, dan sifat tidak bisa diubah.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { cariAudit, detailAudit, pilihanAudit } from "../../src/lib/services/jejak";
import * as jejak from "../../src/lib/services/jejak";
import { simpanKategori } from "../../src/lib/services/master";
import { susunLaporan } from "../../src/lib/services/laporan";
import { jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U, hr: U, site: U;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const kemarin = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const unik = Date.now().toString(36);
let idKategori: string;

beforeAll(async () => {
  [admin, mgr, gudang, hr, site] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "hr.demo", "site.demo"].map(sebagai));
  idKategori = await jalan(admin, (k) => simpanKategori(k, null, { nama: `Audit uji ${unik}` }));
});

describe("Akses", () => {
  it("Admin dan Manajemen boleh membaca jejak audit", async () => {
    for (const u of [admin, mgr]) expect((await jalan(u, (k) => cariAudit(k))).baris.length).toBeGreaterThan(0);
  });
  it("Karyawan (gudang, HR, PIC site) ditolak di server untuk daftar, pilihan, dan detail", async () => {
    const satu = (await jalan(admin, (k) => cariAudit(k))).baris[0].id;
    for (const u of [gudang, hr, site]) {
      await expect(jalan(u, (k) => cariAudit(k))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => pilihanAudit(k))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => detailAudit(k, satu))).rejects.toBeInstanceOf(AksesDitolak);
    }
  });
  it("lapis database: Karyawan hanya bisa membaca catatan tindakannya sendiri walau kueri langsung", async () => {
    const r = await sqlSebagai(gudang, "SELECT count(*)::int AS n FROM audit_log WHERE pengguna_id IS DISTINCT FROM $1", [gudang.id]);
    expect(r.rows[0].n).toBe(0);
  });
});

describe("Saringan", () => {
  it("modul, aksi, dan pengguna menyaring di server", async () => {
    const m = await jalan(admin, (k) => cariAudit(k, { modul: "kategori" }));
    expect(m.baris.length).toBeGreaterThan(0);
    expect(m.baris.every((b) => b.aksi.startsWith("kategori."))).toBe(true);
    const a = await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat" }));
    expect(a.baris.some((b) => b.entitas_id === idKategori)).toBe(true);
    expect(a.baris.every((b) => b.aksi === "kategori.buat")).toBe(true);
    const p = await jalan(admin, (k) => cariAudit(k, { pengguna: gudang.id }));
    expect(p.baris.every((b) => b.pengguna_id === gudang.id)).toBe(true);
  });
  it("rentang tanggal (WIB): hari ini memuat catatan baru, sampai kemarin tidak", async () => {
    expect((await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat", dari: hari, sampai: hari }))).baris.some((b) => b.entitas_id === idKategori)).toBe(true);
    expect((await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat", sampai: kemarin }))).baris.some((b) => b.entitas_id === idKategori)).toBe(false);
  });
  it("pencarian teks menemukan catatan lewat nomor catatan terdampak", async () => {
    const r = await jalan(mgr, (k) => cariAudit(k, { cari: idKategori }));
    expect(r.baris.map((b) => b.aksi)).toContain("kategori.buat");
  });
  it("saringan tidak sah diabaikan dengan peringatan, tidak menyebabkan galat", async () => {
    const r = await jalan(admin, (k) => cariAudit(k, { pengguna: "bukan-uuid", dari: "2026-13-45", modul: "x; DROP TABLE audit_log", aksi: "a' OR 1=1", hasil: "APA", hal: "abc" }));
    expect(r.peringatan).toHaveLength(5);
    expect(r.hal).toBe(1);
    expect(r.baris.length).toBeGreaterThan(0);
  });
  it("rentang terbalik dan aksi yang tidak ada menghasilkan daftar kosong", async () => {
    const t = await jalan(admin, (k) => cariAudit(k, { dari: hari, sampai: kemarin }));
    expect(t.baris).toEqual([]); expect(t.peringatan.join(" ")).toMatch(/lebih akhir/);
    const k0 = await jalan(admin, (k) => cariAudit(k, { aksi: "tidak.ada" }));
    expect(k0.baris).toEqual([]); expect(k0.adaBerikutnya).toBe(false);
  });
});

describe("Halaman", () => {
  it("50 per halaman, terbaru lebih dulu, tanpa tumpang tindih antarhalaman", async () => {
    for (let i = 0; i < 55; i++) await jalan(admin, (k) => simpanKategori(k, null, { nama: `Halaman uji ${unik} ${i}` }));
    const h1 = await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat" }));
    const h2 = await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat", hal: 2 }));
    expect(h1.baris).toHaveLength(50); expect(h1.adaBerikutnya).toBe(true);
    expect(h2.baris.length).toBeGreaterThanOrEqual(5);
    const id1 = h1.baris.map((b) => Number(b.id));
    expect(id1).toEqual([...id1].sort((a, b) => b - a));
    expect(Math.min(...id1)).toBeGreaterThan(Math.max(...h2.baris.map((b) => Number(b.id))));
  });
});

describe("Detail & penyamaran", () => {
  it("detail menampilkan data sesudah yang tercatat dan riwayat catatan yang sama", async () => {
    const id = (await jalan(admin, (k) => cariAudit(k, { aksi: "kategori.buat", cari: idKategori }))).baris[0].id;
    const d = await jalan(mgr, (k) => detailAudit(k, id));
    expect(d?.sesudah).toEqual({ nama: `Audit uji ${unik}` });
    expect(d?.sebelum).toBeNull();
    expect(d?.href).toBe(`/data-induk/kategori/${idKategori}`);
  });
  it("nomor detail tidak sah ditolak; nomor yang tidak ada → null", async () => {
    await expect(jalan(admin, (k) => detailAudit(k, "1 OR 1=1"))).rejects.toBeInstanceOf(Salah);
    expect(await jalan(admin, (k) => detailAudit(k, "999999999999"))).toBeNull();
  });
  it("kunci rahasia & data pribadi disamarkan saat dibaca, termasuk catatan lama yang ditulis langsung", async () => {
    const r = await sqlSebagai(admin, `INSERT INTO audit_log (pengguna_id, login_id, aksi, entitas, hasil, sebelum, sesudah)
      VALUES ($1, 'admin.demo', 'uji.samaran', 'uji', 'BERHASIL', '{"password_hash":"x","nama":"lama"}', '{"nik":"3201","no_rekening":"123","token":"t","mfa_secret_enc":"s","nama":"baru","rinci":{"password":"p"}}') RETURNING id`, [admin.id]);
    const d = await jalan(admin, (k) => detailAudit(k, String(r.rows[0].id)));
    expect(d?.sebelum).toEqual({ password_hash: "[disembunyikan]", nama: "lama" });
    expect(d?.sesudah).toEqual({ nik: "[disembunyikan]", no_rekening: "[disembunyikan]", token: "[disembunyikan]", mfa_secret_enc: "[disembunyikan]", nama: "baru", rinci: { password: "[disembunyikan]" } });
  });
  it("ID login dari percobaan masuk yang tidak dikenal disamarkan dan tidak bisa dicari", async () => {
    // Seperti jalur masuk sungguhan: ditulis tanpa identitas pengguna (migrasi 013 menolak bila atas nama orang lain).
    await sqlSebagai(null, `INSERT INTO audit_log (pengguna_id, login_id, aksi, hasil, alasan) VALUES (NULL, $1, 'auth.masuk', 'DITOLAK', 'ID tidak dikenal')`, [`pwsalahketik${unik}`]);
    const r = await sqlSebagai(admin, "SELECT id FROM audit_log WHERE login_id = $1", [`pwsalahketik${unik}`]);
    expect((await jalan(admin, (k) => cariAudit(k, { cari: `pwsalahketik${unik}` }))).baris).toEqual([]);
    const d = await jalan(admin, (k) => detailAudit(k, String(r.rows[0].id)));
    expect(d?.login_id).toBe("pw•••"); expect(d?.loginDisamarkan).toBe(true);
    const daftar = await jalan(admin, (k) => cariAudit(k, { aksi: "auth.masuk", hasil: "DITOLAK" }));
    expect(daftar.baris.find((b) => b.id === String(r.rows[0].id))?.login_id).toBe("pw•••");
  });
});

describe("Tidak bisa diubah", () => {
  it("layanan tidak menyediakan fungsi ubah/hapus, dan database menolak UPDATE/DELETE/TRUNCATE", async () => {
    expect(Object.keys(jejak).filter((n) => /ubah|hapus|simpan|edit|delete|update/i.test(n))).toEqual([]);
    await expect(sqlSebagai(admin, "UPDATE audit_log SET alasan = 'diubah' WHERE aksi = 'kategori.buat'")).rejects.toThrow();
    await expect(sqlSebagai(mgr, "DELETE FROM audit_log WHERE aksi = 'kategori.buat'")).rejects.toThrow();
    await expect(sqlSebagai(admin, "TRUNCATE audit_log")).rejects.toThrow();
    const n = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE entitas_id = $1 AND aksi = 'kategori.buat'", [idKategori]);
    expect(n.rows[0].n).toBe(1);
  });
});

describe("Ekspor laporan tercatat di jejak audit", () => {
  it("ekspor CSV muncul di modul 'Ekspor data', bisa disaring, dan detailnya tanpa tautan entitas palsu", async () => {
    const admin = await sebagai("admin.demo");
    const h = await jalan(admin, (k) => susunLaporan(k, "posisi-stok", {}, "ekspor"));
    const r = await jalan(admin, (k) => cariAudit(k, { modul: "ekspor", pengguna: admin.id }));
    expect(r.baris[0]).toMatchObject({ aksi: "ekspor.posisi-stok", modul: "ekspor" });
    expect((await jalan(admin, (k) => pilihanAudit(k))).modul).toContainEqual({ nilai: "ekspor", label: "Ekspor data" });
    const d = await jalan(admin, (k) => detailAudit(k, String(r.baris[0].id)));
    expect(d?.sesudah).toMatchObject({ jumlahBaris: h.baris.length });
    expect(d?.href).toBeNull();
  });
});
