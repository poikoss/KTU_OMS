// Regresi penuh (9 Des 2026): celah yang belum tertutup uji lain.
// - Audit tidak bisa ditulis atas nama pengguna lain (temuan, migrasi 013).
// - Q-PO-5 mode "Ya" (hanya di database uji; di development tetap "Tidak"): penerimaan → stok → retur.
import { beforeAll, describe, expect, it } from "vitest";
import { detailBarang, simpanBarang } from "../../src/lib/services/master";
import { buatPR, buatPenawaran, daftarPO, daftarPenawaran } from "../../src/lib/services/pembelian";
import { hapusPenugasan, tambahPenugasan } from "../../src/lib/services/akun";
import { buatPO, putusRevisiPO, catatPenerimaan, ajukanRetur, putusRetur } from "../../src/lib/services/pembelian";
import { catatMutasiManual } from "../../src/lib/services/stok";
import { daftarPengaturan, ubahPengaturan } from "../../src/lib/services/pengaturan";
import { jalan, pool, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, beli: U, tk: U;
let gUtara: string, sUtara: string, pcs: string, vendor: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const baca = (sql: string, p: unknown[] = []) => sqlSebagai(admin, sql, p);
const satu = async (sql: string, p: unknown[] = []) => (await baca(sql, p)).rows[0];
const saldo = async (g: string, b: string) => Number((await satu("SELECT coalesce(sum(qty),0) AS s FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2", [g, b])).s);

beforeAll(async () => {
  [admin, mgr, beli, tk] = await Promise.all(["admin.demo", "manajemen.demo", "beli.demo", "timekeeper.demo"].map(sebagai));
  sUtara = (await satu("SELECT id FROM site WHERE kode = 'UTARA'")).id;
  gUtara = (await satu("SELECT id FROM gudang WHERE site_id = $1 ORDER BY kode LIMIT 1", [sUtara])).id;
  pcs = (await satu("SELECT id FROM satuan WHERE kode = 'PCS'")).id;
  vendor = (await satu("SELECT id FROM vendor WHERE aktif ORDER BY kode LIMIT 1")).id;
});

describe("Audit tidak bisa dipalsukan atas nama orang lain", () => {
  const sisip = (u: U, pengguna: string | null) => sqlSebagai(u,
    "INSERT INTO audit_log (pengguna_id, login_id, aksi, hasil) VALUES ($1, 'palsu', 'uji.palsu', 'BERHASIL')", [pengguna]);

  it("dengan identitas: hanya atas nama sendiri; tanpa identitas (proses masuk) tetap bisa", async () => {
    await expect(sisip(tk, admin.id)).rejects.toThrow(/row-level security/);
    await expect(sisip(tk, null)).rejects.toThrow(/row-level security/);
    await expect(sisip(admin, mgr.id)).rejects.toThrow(/row-level security/);   // Admin pun tidak
    await sisip(tk, tk.id);
    // Tanpa RETURNING: tanpa identitas, catatan audit memang tidak boleh terbaca kembali.
    const r = await pool.query("INSERT INTO audit_log (pengguna_id, login_id, aksi, hasil) VALUES (NULL, 'x', 'auth.masuk', 'DITOLAK')");
    expect(r.rowCount).toBe(1);
    expect(Number((await satu("SELECT count(*) AS n FROM audit_log WHERE aksi = 'uji.palsu' AND pengguna_id <> $1", [tk.id])).n)).toBe(0);
  });
});

describe("Q-PO-5 mode 'Ya' (database uji saja): Pengadaan → Penerimaan → Stok → Retur", () => {
  const atur = async (pilihan: "YA" | "TIDAK") => jalan(admin, async (k) => {
    const p = (await daftarPengaturan(k)).pengaturan.find((x) => x.kunci === "penerimaan_po_masuk_stok")!;
    if (p.pilihan === pilihan && p.status === "DIKONFIRMASI") return;
    await ubahPengaturan(k, "penerimaan_po_masuk_stok", { pilihan, rujukanKeputusan: "MEMO-UJI-PO5", alasan: "Uji integrasi mode penerimaan (sintetis)", versi: p.versi, yakin: true });
  });

  it("penerimaan menambah stok; retur disetujui mengurangi; retur yang membuat saldo minus ditolak utuh", async () => {
    const awal = (await satu("SELECT nilai FROM pengaturan WHERE kunci = 'penerimaan_po_masuk_stok'")).nilai.aktif as boolean;
    await atur("YA");
    try {
      const barang = await jalan(admin, (k) => simpanBarang(k, null, { nama: `Barang uji PO5 ${Date.now() % 1e6}`, satuanId: pcs }));
      const po = await jalan(beli, (k) => buatPO(k, {
        vendorId: vendor, siteTujuanId: sUtara, gudangTujuanId: gUtara, prId: null, tanggal: hari, ppnNilai: 0, biayaTambahan: 0,
        baris: [{ barangId: barang, deskripsi: "", satuan: "", qty: 5, harga: 1_000, diskonBentuk: null, diskonNilai: 0 }],
      }));
      await jalan(mgr, async (k) => putusRevisiPO(k, (await k.db.query("SELECT id FROM po_revisi WHERE po_id = $1 AND revisi_no = 0", [po])).rows[0].id, "SETUJUI", null));
      const pb = (await satu("SELECT id FROM po_baris WHERE po_id = $1", [po])).id;
      const trm = await jalan(admin, (k) => catatPenerimaan(k, po, { gudangId: gUtara, tanggal: hari, baris: [{ poBarisId: pb, qtyBaik: 5, qtyDitolak: 0 }] }));
      expect((await satu("SELECT masuk_stok FROM penerimaan WHERE id = $1", [trm])).masuk_stok).toBe(true);
      expect(await saldo(gUtara, barang)).toBe(5);
      expect((await satu("SELECT count(*) AS n FROM stok_mutasi WHERE ref_id = $1", [trm])).n).toBe("1");

      // Pengaturan berubah kembali ke "Tidak" tidak mengubah penerimaan yang sudah tercatat "masuk stok".
      await atur("TIDAK");
      const pnb = (await satu("SELECT id FROM penerimaan_baris WHERE penerimaan_id = $1", [trm])).id;
      const r1 = await jalan(admin, (k) => ajukanRetur(k, trm, { tanggal: hari, alasan: "Cacat (uji)", baris: [{ penerimaanBarisId: pnb, qty: 2 }] }));
      await jalan(mgr, (k) => putusRetur(k, r1, "SETUJUI", null));
      expect(await saldo(gUtara, barang)).toBe(3);

      // Sisa stok terpakai, lalu retur berikutnya disetujui → saldo akan minus → ditolak, retur tetap menunggu.
      await jalan(admin, (k) => catatMutasiManual(k, { jenis: "KELUAR", gudangId: gUtara, tanggal: hari, baris: [{ barangId: barang, qty: 3 }] }));
      const r2 = await jalan(admin, (k) => ajukanRetur(k, trm, { tanggal: hari, alasan: "Cacat lagi (uji)", baris: [{ penerimaanBarisId: pnb, qty: 1 }] }));
      await expect(jalan(mgr, (k) => putusRetur(k, r2, "SETUJUI", null))).rejects.toThrow(/stok|sisa/i);
      expect((await satu("SELECT status FROM retur WHERE id = $1", [r2])).status).toBe("DIAJUKAN");
      expect(Number((await satu("SELECT count(*) AS n FROM persetujuan WHERE dokumen_id = $1 AND aksi = 'SETUJUI'", [r2])).n)).toBe(0);
      expect(await saldo(gUtara, barang)).toBe(0);
      await jalan(mgr, (k) => putusRetur(k, r2, "TOLAK", "Barang sudah terpakai (uji)"));
    } finally {
      await atur(awal ? "YA" : "TIDAK");
    }
  });
});

describe("R1: RLS tabel pembelian & karyawan (lapis kedua, kueri SQL langsung)", () => {
  let site: U, gudang: U, hr: U, sSelatan: string, gSelatan: string, prSel: string, poSel: string, poUtara: string, vendorSel: string, barang: string;
  const n = async (u: U | null, sql: string, p: unknown[] = []) => Number((await sqlSebagai(u, sql, p)).rows[0].n);
  const ada = async (u: U | null, tabel: string, idx: string) => n(u, `SELECT count(*) AS n FROM ${tabel} WHERE id = $1`, [idx]);

  beforeAll(async () => {
    [site, gudang, hr] = await Promise.all(["site.demo", "gudang.demo", "hr.demo"].map(sebagai));
    sSelatan = (await satu("SELECT id FROM site WHERE kode = 'SELATAN'")).id;
    gSelatan = (await satu("SELECT id FROM gudang WHERE site_id = $1 ORDER BY kode LIMIT 1", [sSelatan])).id;
    barang = await jalan(admin, (k) => simpanBarang(k, null, { nama: `Barang uji RLS ${Date.now() % 1e6}`, satuanId: pcs }));
    vendorSel = (await satu("SELECT id FROM vendor WHERE aktif ORDER BY kode DESC LIMIT 1")).id;
    prSel = await jalan(admin, (k) => buatPR(k, { siteId: sSelatan, tanggal: hari, keperluan: "Uji RLS Selatan", baris: [{ barangId: barang, deskripsi: "x", satuan: "PCS", qty: 1 }] }));
    const po = (s: string, g: string, v: string) => jalan(beli, (k) => buatPO(k, { vendorId: v, siteTujuanId: s, gudangTujuanId: g, prId: null, tanggal: hari, ppnNilai: 0, biayaTambahan: 0,
      baris: [{ barangId: barang, deskripsi: "", satuan: "", qty: 1, harga: 500, diskonBentuk: null, diskonNilai: 0 }] }));
    poSel = await po(sSelatan, gSelatan, vendorSel);
    poUtara = await po(sUtara, gUtara, vendor);
  });

  it("PIC Site Utara: PR hanya site-nya; tidak melihat PO, penawaran, faktur, retur, vendor; karyawan hanya diri sendiri & driver kirimannya", async () => {
    expect(await n(site, "SELECT count(*) AS n FROM pr WHERE site_id <> $1", [sUtara])).toBe(0);
    expect(await n(site, "SELECT count(*) AS n FROM pr")).toBeGreaterThan(0);
    expect(await n(site, "SELECT count(*) AS n FROM pr_baris b JOIN pr ON pr.id = b.pr_id WHERE pr.site_id <> $1", [sUtara])).toBe(0);
    for (const t of ["po", "po_baris", "po_revisi", "po_baris_revisi", "penawaran", "faktur", "faktur_baris", "nota", "retur", "vendor"]) {
      expect(await n(site, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    }
    const kar = (await sqlSebagai(site, "SELECT id FROM karyawan")).rows.map((r) => r.id);
    const boleh = (await baca(`SELECT karyawan_id AS id FROM pengguna WHERE id = $1 UNION
      SELECT driver_karyawan_id FROM surat_jalan WHERE driver_karyawan_id IS NOT NULL AND site_tujuan_id = $2`, [site.id, sUtara])).rows.map((r) => r.id);
    expect(kar.every((x) => boleh.includes(x))).toBe(true);
    expect(kar.length).toBeLessThan(Number((await satu("SELECT count(*) AS n FROM karyawan")).n));
  });

  it("Logistik Gudang Pusat: PO gudang/site-nya saja; vendor hanya yang ada di PO terlihat; tidak melihat PR", async () => {
    expect(await ada(gudang, "po", poSel)).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM pr")).toBe(0);
    const vTerlihat = (await sqlSebagai(gudang, "SELECT id FROM vendor")).rows.map((r) => r.id);
    const vPo = (await sqlSebagai(gudang, "SELECT DISTINCT vendor_id AS id FROM po")).rows.map((r) => r.id);
    expect(vTerlihat.sort()).toEqual(vPo.sort());
    expect(await n(gudang, "SELECT count(*) AS n FROM faktur f WHERE NOT EXISTS (SELECT 1 FROM po WHERE po.id = f.po_id)")).toBe(0);
  });

  it("B4: daftar PO tidak memuat/mencari nama vendor bagi pengguna tanpa harga.lihat", async () => {
    const nama = (await satu("SELECT nama FROM vendor WHERE id = $1", [vendor])).nama as string;
    const gPusat = (await satu("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'")).id as string;
    const sPusat = (await satu("SELECT site_id FROM gudang WHERE id = $1", [gPusat])).site_id as string;
    const poPusat = await jalan(beli, (k) => buatPO(k, { vendorId: vendor, siteTujuanId: sPusat, gudangTujuanId: gPusat, prId: null, tanggal: hari, ppnNilai: 0, biayaTambahan: 0,
      baris: [{ barangId: barang, deskripsi: "", satuan: "", qty: 1, harga: 500, diskonBentuk: null, diskonNilai: 0 }] }));
    const d = await jalan(gudang, (k) => daftarPO(k));
    expect(d.some((r) => r.id === poPusat)).toBe(true);
    expect(d.every((r) => !("vendor" in r))).toBe(true);
    expect(await jalan(gudang, (k) => daftarPO(k, { cari: nama }))).toHaveLength(0);
    const b = await jalan(beli, (k) => daftarPO(k, { cari: nama }));
    expect(b.some((r) => r.id === poUtara && r.vendor === nama)).toBe(true);
  });

  it("B10: daftar penawaran tidak memuat/mencari vendor & nomor vendor bagi pengguna tanpa harga.lihat", async () => {
    const nama = (await satu("SELECT nama FROM vendor WHERE id = $1", [vendor])).nama as string;
    const noVendor = `QV-B10-${Date.now() % 1e6}`;
    const id = await jalan(beli, (k) => buatPenawaran(k, { vendorId: vendor, nomorVendor: noVendor, tanggal: hari,
      baris: [{ barangId: barang, deskripsi: "uji B10", satuan: "PCS", qty: 1, harga: 500, diskonBentuk: null, diskonNilai: 0 }] }));
    const g = await jalan(gudang, (k) => daftarPenawaran(k));
    expect(g.some((r) => r.id === id)).toBe(true); // RLS mengizinkan baris; yang diuji adalah penyaringan kolom
    expect(g.every((r) => !("vendor" in r) && !("nomor_vendor" in r))).toBe(true);
    expect(await jalan(gudang, (k) => daftarPenawaran(k, { cari: noVendor }))).toHaveLength(0);
    expect((await jalan(gudang, (k) => daftarPenawaran(k, { cari: nama }))).every((r) => !("vendor" in r))).toBe(true);
    const b = await jalan(beli, (k) => daftarPenawaran(k, { cari: noVendor }));
    expect(b.map((r) => r.id)).toEqual([id]);
    expect(b[0].vendor).toBe(nama);
  });

  it("Timekeeper & HR: melihat karyawan (pilih driver / data HR), tidak melihat pembelian", async () => {
    const semua = Number((await satu("SELECT count(*) AS n FROM karyawan")).n);
    expect(await n(tk, "SELECT count(*) AS n FROM karyawan")).toBe(semua);
    expect(await n(hr, "SELECT count(*) AS n FROM karyawan")).toBe(semua);
    for (const u of [tk, hr]) for (const t of ["pr", "po", "vendor", "faktur", "penawaran"]) expect(await n(u, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
  });

  it("Purchasing & Manajemen melihat semua; tanpa identitas tidak ada baris sama sekali", async () => {
    for (const u of [beli, mgr]) { expect(await ada(u, "po", poSel)).toBe(1); expect(await ada(u, "pr", prSel)).toBe(1); expect(await ada(u, "vendor", vendorSel)).toBe(1); }
    for (const t of ["pr", "po", "vendor", "karyawan", "faktur", "retur", "penawaran", "po_baris"]) expect(await n(null, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
  });

  it("penyetuju yang ditugaskan per site melihat dokumen site itu saja", async () => {
    const t = await jalan(admin, async (k) => { await tambahPenugasan(k, hr.id, "PR", sSelatan); return (await k.db.query("SELECT id FROM penugasan_persetujuan WHERE pengguna_id = $1 AND jenis_dokumen = 'PR'", [hr.id])).rows[0].id as string; });
    try {
      expect(await ada(hr, "pr", prSel)).toBe(1);
      expect(await n(hr, "SELECT count(*) AS n FROM pr WHERE site_id <> $1", [sSelatan])).toBe(0);
      expect(await n(hr, "SELECT count(*) AS n FROM po")).toBe(0);   // penugasan PR tidak membuka PO
    } finally { await jalan(admin, (k) => hapusPenugasan(k, t)); }
    expect(await ada(hr, "pr", prSel)).toBe(0);
  });

  it("tulis lewat SQL di luar izin/cakupan tidak mengubah apa pun", async () => {
    await expect(sqlSebagai(tk, "INSERT INTO pr (nomor, site_id, tanggal, dibuat_oleh) VALUES ('X-RLS-1', $1, current_date, $2)", [sUtara, tk.id])).rejects.toThrow(/row-level security/);
    await expect(sqlSebagai(site, "INSERT INTO pr (nomor, site_id, tanggal, dibuat_oleh) VALUES ('X-RLS-2', $1, current_date, $2)", [sSelatan, site.id])).rejects.toThrow(/row-level security/);
    await expect(sqlSebagai(gudang, "INSERT INTO vendor (kode, nama) VALUES ('X-RLS', 'Vendor palsu')")).rejects.toThrow(/row-level security/);
    await expect(sqlSebagai(hr, "INSERT INTO po (nomor, vendor_id, site_tujuan_id, tanggal, dibuat_oleh) VALUES ('X-RLS-3', $1, $2, current_date, $3)", [vendor, sUtara, hr.id])).rejects.toThrow(/row-level security/);
    await expect(sqlSebagai(gudang, "INSERT INTO karyawan (nomor_karyawan, nama) VALUES ('X-RLS', 'Palsu')")).rejects.toThrow(/row-level security/);
    expect((await sqlSebagai(gudang, "UPDATE po SET status = 'DITUTUP' WHERE id = $1", [poSel])).rowCount).toBe(0);
    await expect(sqlSebagai(site, "UPDATE pr SET keperluan = 'diubah' WHERE id = $1", [prSel])).rejects.toThrow(/permission denied/);  // isi PR tidak bisa diubah (017)
    expect((await sqlSebagai(site, "UPDATE pr SET status = 'DIBATALKAN' WHERE id = $1", [prSel])).rowCount).toBe(0);
    expect((await sqlSebagai(hr, "UPDATE vendor SET nama = 'diubah' WHERE id = $1", [vendorSel])).rowCount).toBe(0);
    expect((await sqlSebagai(tk, "UPDATE karyawan SET nama = 'diubah' WHERE true")).rowCount).toBe(0);
    expect((await satu("SELECT status FROM po WHERE id = $1", [poSel])).status).not.toBe("DITUTUP");
  });

  it("hitungan pemakaian data induk tetap global walau pengguna tidak melihat dokumennya; tanpa identitas ditolak", async () => {
    const d = (await jalan(site, (k) => detailBarang(k, barang)))!;
    expect(d.pemakaian.po).toBe(3);           // PO Selatan, Utara & Pusat (uji B4), walau PIC Site tidak melihat PO
    expect(d.pemakaian.pr).toBe(1);           // PR Selatan
    await expect(sqlSebagai(null, "SELECT pemakaian_data_induk('vendor', $1)", [vendor])).rejects.toThrow(/Tanpa identitas/);
    expect(poUtara).toBeTruthy();
  });
});
