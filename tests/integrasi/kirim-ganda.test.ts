// Proteksi kirim ganda formulir: token kirim-sekali diklaim di transaksi yang sama dengan aksinya.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { Salah } from "../../src/lib/galat";
import { klaimKunci } from "../../src/lib/halaman";
import { buatSJ } from "../../src/lib/services/distribusi";
import type { Ktx } from "../../src/lib/services/konteks";
import { jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, gudang: U, site: U;
let gPusat: string, sUtara: string, oli: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const baca = (sql: string, p: unknown[] = []) => sqlSebagai(admin, sql, p);
const jumlahSJ = async (catatan: string) => (await baca("SELECT count(*)::int AS n FROM surat_jalan WHERE catatan = $1", [catatan])).rows[0].n as number;
/** Meniru lakukanForm: klaim token lalu jalankan layanan, dalam satu transaksi. */
const kirim = (u: U, kunci: string | null, fn: (k: Ktx) => Promise<unknown>) => jalan(u, async (k) => { await klaimKunci(k, kunci); return fn(k); });
const sjBaru = (catatan: string, qty = 1) => (k: Ktx) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara, catatan, baris: [{ barangId: oli, qty }] });

beforeAll(async () => {
  [admin, gudang, site] = await Promise.all(["admin.demo", "gudang.demo", "site.demo"].map(sebagai));
  gPusat = (await baca("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'")).rows[0].id;
  sUtara = (await baca("SELECT id FROM site WHERE kode = 'UTARA'")).rows[0].id;
  oli = (await baca("SELECT id FROM barang WHERE part_number = 'DEMO-OM-010'")).rows[0].id;
});

describe("kirim ganda formulir", () => {
  it("token yang sama dikirim dua kali berurutan: dokumen hanya dibuat sekali", async () => {
    const t = randomUUID(), c = `uji-ganda-${t}`;
    await kirim(gudang, t, sjBaru(c));
    await expect(kirim(gudang, t, sjBaru(c))).rejects.toThrow(/sudah dikirim/);
    expect(await jumlahSJ(c)).toBe(1);
  });

  it("token yang sama dikirim bersamaan (klik ganda): hanya satu yang lolos", async () => {
    const t = randomUUID(), c = `uji-ganda-${t}`;
    const h = await Promise.allSettled([1, 2, 3].map(() => kirim(gudang, t, sjBaru(c))));
    expect(h.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of h) if (x.status === "rejected") expect(x.reason).toBeInstanceOf(Salah);
    expect(await jumlahSJ(c)).toBe(1);
  });

  it("bila kiriman pertama gagal, token belum terpakai dan perbaikan bisa dikirim lagi", async () => {
    const t = randomUUID(), c = `uji-ganda-${t}`;
    await expect(kirim(gudang, t, sjBaru(c, -1))).rejects.toThrow();
    await kirim(gudang, t, sjBaru(c, 1));
    expect(await jumlahSJ(c)).toBe(1);
  });

  it("token berbeda = kiriman sah yang berbeda; tanpa token tetap berjalan", async () => {
    const c = `uji-ganda-${randomUUID()}`;
    await kirim(gudang, randomUUID(), sjBaru(c));
    await kirim(gudang, randomUUID(), sjBaru(c));
    await kirim(gudang, null, sjBaru(c));
    expect(await jumlahSJ(c)).toBe(3);
  });

  it("token tidak sah ditolak; token milik pengguna lain tidak terlihat", async () => {
    await expect(kirim(gudang, "bukan-uuid", sjBaru("x"))).rejects.toThrow(/tidak sah/);
    const t = randomUUID();
    await kirim(gudang, t, async () => null);
    expect((await sqlSebagai(site, "SELECT count(*)::int AS n FROM kunci_aksi WHERE kunci = $1", [t])).rows[0].n).toBe(0);
    await expect(sqlSebagai(site, "INSERT INTO kunci_aksi (kunci, pengguna_id) VALUES ($1,$2)", [randomUUID(), gudang.id])).rejects.toThrow();
    await expect(sqlSebagai(gudang, "DELETE FROM kunci_aksi WHERE kunci = $1", [t])).rejects.toThrow();
  });

  it("pembersihan berkala: hanya token > 7 hari yang dihapus, tercatat di audit, tanpa hak DELETE", async () => {
    const lama = randomUUID(), batas = randomUUID(), baru = randomUUID();
    await sqlSebagai(gudang, "INSERT INTO kunci_aksi (kunci, pengguna_id, dibuat_pada) VALUES ($1,$4, now() - interval '8 days'), ($2,$4, now() - interval '6 days 23 hours'), ($3,$4, now())",
      [lama, batas, baru, gudang.id]);
    // Dipanggil oleh akun aplikasi (tanpa identitas pengguna, seperti pemicu berkala di server).
    const n = Number((await sqlSebagai(null, "SELECT bersihkan_kunci_aksi() AS n")).rows[0].n);
    expect(n).toBeGreaterThanOrEqual(1);
    const sisa = (await sqlSebagai(gudang, "SELECT kunci FROM kunci_aksi WHERE kunci = ANY($1::uuid[])", [[lama, batas, baru]])).rows.map((r) => r.kunci);
    expect(sisa.sort()).toEqual([batas, baru].sort());
    const a = await baca("SELECT sesudah FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi' ORDER BY id DESC LIMIT 1");
    expect(a.rows[0].sesudah).toMatchObject({ jumlah: n, batas_umur_hari: 7 });
    // Tidak ada yang tersisa untuk dihapus: putaran berikut tidak menulis audit kosong.
    const sebelum = (await baca("SELECT count(*)::int AS n FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi'")).rows[0].n;
    expect(Number((await sqlSebagai(null, "SELECT bersihkan_kunci_aksi() AS n")).rows[0].n)).toBe(0);
    expect((await baca("SELECT count(*)::int AS n FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi'")).rows[0].n).toBe(sebelum);
    // Batas umur tidak bisa diatur pemanggil, dan hapus langsung tetap ditolak.
    await expect(sqlSebagai(null, "SELECT bersihkan_kunci_aksi(interval '0')")).rejects.toThrow();
    await expect(sqlSebagai(gudang, "DELETE FROM kunci_aksi WHERE kunci = $1", [baru])).rejects.toThrow();
  });
});
