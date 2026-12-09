// Uji integrasi lapisan layanan terhadap PostgreSQL sungguhan (database uji, data sintetis).
// Memastikan otorisasi ditegakkan di server/database, bukan hanya di tampilan.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { catatMutasiManual, ajukanPenyesuaian, putusKoreksi, ajukanPembalikan } from "../../src/lib/services/stok";
import {
  putusPR, buatPO, putusRevisiPO, catatPenerimaan, ajukanRetur, putusRetur, catatFaktur, putusFaktur,
  catatNota, putusNota, posisiPO, detailPO, ajukanRevisiPO,
} from "../../src/lib/services/pembelian";
import { buatSJ, kirimSJ, terimaSJ } from "../../src/lib/services/distribusi";
import { tambahPenugasan, buatAkun, resetPassword } from "../../src/lib/services/akun";
import { dataPribadi } from "../../src/lib/services/karyawan";
import { ajukanAturan } from "../../src/lib/services/insentif";
import { ubahPengaturan } from "../../src/lib/services/pengaturan";
import { daftarAjuan } from "../../src/lib/services/beranda";
import { id, jalan, sebagai, sqlSebagai, type U, baca } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, beli: U, hr: U;
let gPusat: string, gUtara: string, sUtara: string, barangA: string, barangOli: string, vendor: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

beforeAll(async () => {
  [admin, mgr, gudang, site, beli, hr] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo", "hr.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  gUtara = await id("SELECT id FROM gudang WHERE kode = 'GDG-UTARA'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  barangA = await id("SELECT id FROM barang WHERE part_number = 'DEMO-FO-001'");
  barangOli = await id("SELECT id FROM barang WHERE part_number = 'DEMO-OM-010'");
  vendor = await id("SELECT id FROM vendor ORDER BY kode LIMIT 1");
});


describe("Stok & ledger", () => {
  it("petugas gudang bisa mencatat barang masuk di gudangnya", async () => {
    const no = await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, pihak: "Pemasok contoh", baris: [{ barangId: barangA, qty: 5 }] }));
    expect(no).toMatch(/^BM-\d{4}-\d{5}$/);
  });

  it("petugas gudang DITOLAK mencatat di gudang lain (dicek di server) dan penolakannya tercatat", async () => {
    await expect(jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gUtara, tanggal: hari, baris: [{ barangId: barangA, qty: 1 }] })))
      .rejects.toBeInstanceOf(AksesDitolak);
    const r = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE login_id = 'gudang.demo' AND hasil = 'DITOLAK'");
    expect(r.rows[0].n).toBeGreaterThan(0);
  });

  it("manajemen (baca-saja) tidak bisa mencatat stok", async () => {
    await expect(jalan(mgr, (k) => catatMutasiManual(k, { jenis: "KELUAR", gudangId: gPusat, tanggal: hari, baris: [{ barangId: barangA, qty: 1 }] })))
      .rejects.toBeInstanceOf(AksesDitolak);
  });

  it("barang keluar melebihi sisa stok ditolak dengan pesan yang jelas", async () => {
    await expect(jalan(gudang, (k) => catatMutasiManual(k, { jenis: "KELUAR", gudangId: gPusat, tanggal: hari, baris: [{ barangId: barangA, qty: 100_000 }] })))
      .rejects.toThrow(/tidak cukup/);
  });

  it("ledger stok dan audit tidak bisa diubah atau dihapus lewat akun aplikasi", async () => {
    await expect(sqlSebagai(admin, "UPDATE stok_mutasi SET qty = 999 WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM stok_mutasi WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "UPDATE audit_log SET aksi = 'x' WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM audit_log WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "TRUNCATE audit_log")).rejects.toThrow();
  });

  it("penyesuaian stok butuh persetujuan orang lain; Admin tidak bisa menyetujui buatannya sendiri", async () => {
    const ks = await jalan(admin, (k) => ajukanPenyesuaian(k, { gudangId: gPusat, tanggal: hari, alasan: "Hasil opname contoh", baris: [{ barangId: barangA, qty: -1 }] }));
    await expect(jalan(admin, (k) => putusKoreksi(k, ks, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    const sebelum = await sqlSebagai(admin, "SELECT coalesce(sum(qty),0)::numeric AS s FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2", [gPusat, barangA]);
    await jalan(mgr, (k) => putusKoreksi(k, ks, "SETUJUI", "Sesuai hasil hitung"));
    const sesudah = await sqlSebagai(admin, "SELECT coalesce(sum(qty),0)::numeric AS s FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2", [gPusat, barangA]);
    expect(Number(sesudah.rows[0].s)).toBe(Number(sebelum.rows[0].s) - 1);
    await expect(jalan(mgr, (k) => putusKoreksi(k, ks, "SETUJUI", null))).rejects.toBeInstanceOf(Salah);
  });

  it("pembalikan membuat catatan pembalik, catatan asli tetap ada", async () => {
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, keterangan: "salah catat", baris: [{ barangId: barangOli, qty: 7 }] }));
    const m = await sqlSebagai(admin, "SELECT id FROM stok_mutasi WHERE keterangan = 'salah catat'");
    const ks = await jalan(gudang, (k) => ajukanPembalikan(k, m.rows[0].id, "Barang ternyata tidak datang"));
    await jalan(admin, (k) => putusKoreksi(k, ks, "SETUJUI", null));
    const r = await sqlSebagai(admin, "SELECT qty FROM stok_mutasi WHERE membalik_id = $1 OR id = $1 ORDER BY dibuat_pada", [m.rows[0].id]);
    expect(r.rows.map((x) => Number(x.qty))).toEqual([7, -7]);
  });
});

describe("Lapis kedua: RLS di database", () => {
  it("PIC Site Utara hanya melihat ledger gudang di site-nya, walau kueri tanpa filter", async () => {
    const r = await sqlSebagai(site, "SELECT DISTINCT gudang_id FROM stok_mutasi");
    expect(r.rows.map((x) => x.gudang_id)).toEqual([gUtara]);
  });
  it("tanpa identitas pengguna, ledger tidak terbaca sama sekali", async () => {
    const r = await sqlSebagai(null, "SELECT count(*)::int AS n FROM stok_mutasi");
    expect(r.rows[0].n).toBe(0);
  });
  it("data pribadi (L4) tidak terbaca oleh HR tanpa izin L4 maupun manajemen; Admin bisa", async () => {
    expect((await sqlSebagai(hr, "SELECT count(*)::int AS n FROM karyawan_pribadi")).rows[0].n).toBe(0);
    expect((await sqlSebagai(mgr, "SELECT count(*)::int AS n FROM karyawan_pribadi")).rows[0].n).toBe(0);
    expect((await sqlSebagai(admin, "SELECT count(*)::int AS n FROM karyawan_pribadi")).rows[0].n).toBe(1);
    await expect(jalan(hr, (k) => dataPribadi(k, "00000000-0000-0000-0000-000000000000", false))).rejects.toBeInstanceOf(AksesDitolak);
  });
  it("Admin melihat L4 termasking secara default; membuka nilai asli tercatat di audit", async () => {
    const kid = await id("SELECT karyawan_id AS id FROM pengguna WHERE login_id = 'admin.demo'");
    const drv = (await sqlSebagai(admin, "SELECT karyawan_id FROM karyawan_pribadi LIMIT 1")).rows[0].karyawan_id;
    const m = await jalan(admin, (k) => dataPribadi(k, drv, false));
    expect(m?.nik).toMatch(/^\d{6}•+$/);
    const b = await jalan(admin, (k) => dataPribadi(k, drv, true));
    expect(b?.nik).toMatch(/^\d{16}$/);
    const a = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE aksi = 'karyawan.pribadi.buka' AND entitas_id = $1", [drv]);
    expect(a.rows[0].n).toBe(1);
    expect(kid).toBeTruthy();
  });
});

describe("Pembelian: 4 lapis, tidak menimpa, maker-checker", () => {
  let poId = "";
  it("PR contoh disetujui manajemen (bukan pembuatnya)", async () => {
    const pr = await id("SELECT id FROM pr WHERE nomor = 'PR-CONTOH-00001'");
    await expect(jalan(site, (k) => putusPR(k, pr, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    await jalan(mgr, (k) => putusPR(k, pr, "SETUJUI", null));
  });

  it("purchasing membuat PO; pembuat tidak bisa menerbitkan PO-nya sendiri", async () => {
    const pr = await id("SELECT id FROM pr WHERE nomor = 'PR-CONTOH-00001'");
    poId = await jalan(beli, (k) => buatPO(k, {
      vendorId: vendor, siteTujuanId: sUtara, gudangTujuanId: gUtara, prId: pr, tanggal: hari, ppnNilai: 11_000, biayaTambahan: 0,
      baris: [{ barangId: barangA, deskripsi: "", satuan: "", qty: 10, harga: 10_000, diskonBentuk: null, diskonNilai: 0 }],
    }));
    const rev0 = await id("SELECT id FROM po_revisi WHERE po_id = $1 AND revisi_no = 0", [poId]);
    await expect(jalan(beli, (k) => putusRevisiPO(k, rev0, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    const ajuanMgr = await jalan(mgr, (k) => daftarAjuan(k));
    expect(ajuanMgr.some((a) => a.id === rev0 && a.bolehPutus)).toBe(true);
    await jalan(mgr, (k) => putusRevisiPO(k, rev0, "SETUJUI", null));
    expect((await baca("SELECT status FROM po WHERE id = $1", [poId])).rows[0].status).toBe("TERBIT");
  });

  it("penyetuju PO tidak boleh merangkap penerima barang", async () => {
    await expect(jalan(mgr, (k) => catatPenerimaan(k, poId, { gudangId: gUtara, tanggal: hari, baris: [] }))).rejects.toBeInstanceOf(AksesDitolak);
  });

  it("penerimaan bertahap, barang ditolak, retur, faktur, nota → posisi 10/9/8/1/1/7, sisa 0–3", async () => {
    // Admin menerima di gudang utara (Admin bukan pembuat/penyetuju PO ini).
    const pb = await id("SELECT id FROM po_baris WHERE po_id = $1", [poId]);
    const t1 = await jalan(admin, (k) => catatPenerimaan(k, poId, { gudangId: gUtara, tanggal: hari, noSjVendor: "SJV-CONTOH-1",
      baris: [{ poBarisId: pb, qtySjVendor: 6, qtyBaik: 4, qtyDitolak: 1, alasanTolak: "Rusak saat tiba" }] }));
    await jalan(admin, (k) => catatPenerimaan(k, poId, { gudangId: gUtara, tanggal: hari, baris: [{ poBarisId: pb, qtyBaik: 4, qtyDitolak: 0 }] }));
    const tanda = await baca("SELECT tanda_selisih FROM penerimaan_baris WHERE penerimaan_id = $1", [t1]);
    expect(tanda.rows[0].tanda_selisih).toContain("KURANG_DARI_SJ");

    const pnb = await id("SELECT id FROM penerimaan_baris WHERE penerimaan_id = $1", [t1]);
    await expect(jalan(admin, (k) => ajukanRetur(k, t1, { tanggal: hari, alasan: "x", baris: [{ penerimaanBarisId: pnb, qty: 5 }] }))).rejects.toThrow(/melebihi/);
    const rt = await jalan(admin, (k) => ajukanRetur(k, t1, { tanggal: hari, alasan: "Cacat ditemukan setelah diterima", baris: [{ penerimaanBarisId: pnb, qty: 1 }] }));
    await jalan(mgr, (k) => putusRetur(k, rt, "SETUJUI", null));

    // Penerima barang tidak boleh mencatat faktur untuk PO yang sama.
    await expect(jalan(admin, (k) => catatFaktur(k, poId, { nomorFakturVendor: "X", tanggalFaktur: hari, baris: [{ poBarisId: pb, qty: 1, harga: 1, diskonBentuk: null, diskonNilai: 0 }] })))
      .rejects.toBeInstanceOf(AksesDitolak);
    const f1 = await jalan(beli, (k) => catatFaktur(k, poId, { nomorFakturVendor: "INV-CONTOH-1", tanggalFaktur: hari, ppnNilai: 4_400,
      baris: [{ poBarisId: pb, qty: 4, harga: 10_000, diskonBentuk: null, diskonNilai: 0 }] }));
    const f2 = await jalan(beli, (k) => catatFaktur(k, poId, { nomorFakturVendor: "INV-CONTOH-2", tanggalFaktur: hari,
      baris: [{ poBarisId: pb, qty: 4, harga: 10_500, diskonBentuk: null, diskonNilai: 0 }] }));
    const fb2 = await baca("SELECT tanda_selisih FROM faktur_baris WHERE faktur_id = $1", [f2]);
    expect(fb2.rows[0].tanda_selisih).toContain("HARGA_BEDA");
    expect(fb2.rows[0].tanda_selisih).toContain("QTY_MELEBIHI_DITERIMA");
    await jalan(mgr, (k) => putusFaktur(k, f1, "SETUJUI", null));
    await jalan(mgr, (k) => putusFaktur(k, f2, "SETUJUI", "Selisih harga diterima (contoh)"));
    const fbr = await id("SELECT id FROM faktur_baris WHERE faktur_id = $1", [f1]);
    const rb = await id("SELECT id FROM retur_baris WHERE retur_id = $1", [rt]);
    const nk = await jalan(beli, (k) => catatNota(k, f1, { jenis: "KREDIT", tanggal: hari, alasan: "Kredit atas retur", baris: [{ fakturBarisId: fbr, returBarisId: rb, qty: 1, nilai: 10_000 }] }));
    await jalan(admin, (k) => putusNota(k, nk, "SETUJUI", null));

    const pos = await jalan(admin, (k) => posisiPO(k, poId));
    expect(pos.get(pb)).toMatchObject({ dipesan: 10, datang: 9, baik: 8, ditolak: 1, dikembalikan: 1, ditagih: 7, sisaMin: 0, sisaMax: 3 });
    // Harga PO asli tetap utuh walau faktur menagih harga berbeda.
    const hp = await baca("SELECT harga_satuan FROM po_baris_revisi WHERE po_baris_id = $1", [pb]);
    expect(Number(hp.rows[0].harga_satuan)).toBe(10_000);
  });

  it("revisi PO tidak boleh membuat qty dipesan di bawah barang yang sudah dipegang", async () => {
    const pb = await id("SELECT id FROM po_baris WHERE po_id = $1", [poId]);
    await expect(jalan(beli, (k) => ajukanRevisiPO(k, poId, { alasan: "Kurangi", baris: [{ poBarisId: pb, qty: 5, harga: 10_000, diskonBentuk: null, diskonNilai: 0 }] })))
      .rejects.toThrow(/lebih kecil/);
    const rev = await jalan(beli, (k) => ajukanRevisiPO(k, poId, { alasan: "Tambah qty", baris: [{ poBarisId: pb, qty: 12, harga: 9_500, diskonBentuk: null, diskonNilai: 0 }] }));
    await jalan(admin, (k) => putusRevisiPO(k, rev, "SETUJUI", null));
    const v = await baca("SELECT r.revisi_no, pbr.qty, pbr.harga_satuan FROM po_baris_revisi pbr JOIN po_revisi r ON r.id = pbr.po_revisi_id WHERE pbr.po_baris_id = $1 ORDER BY r.revisi_no", [pb]);
    expect(v.rows.map((x) => [x.revisi_no, Number(x.qty), Number(x.harga_satuan)])).toEqual([[0, 10, 10_000], [1, 12, 9_500]]);
  });

  it("harga disembunyikan di server untuk peran tanpa izin harga (logistik gudang)", async () => {
    const d = await jalan(gudang, (k) => detailPO(k, poId));
    const json = JSON.stringify(d);
    expect(json).not.toMatch(/harga_satuan|total_hitung|ppn_nilai|subtotal/);
    const d2 = await jalan(beli, (k) => detailPO(k, poId));
    expect(JSON.stringify(d2)).toMatch(/harga_satuan/);
  });

  it("baris dokumen yang sudah dicatat tidak bisa diubah", async () => {
    await expect(sqlSebagai(admin, "UPDATE faktur_baris SET harga_satuan = 1 WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "UPDATE po_baris_revisi SET harga_satuan = 1 WHERE true")).rejects.toThrow();
  });
});

describe("Distribusi", () => {
  it("surat jalan: kirim mengurangi stok asal; konfirmasi hanya oleh PIC site tujuan", async () => {
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara, penerimaNama: "Penerima contoh", baris: [{ barangId: barangOli, qty: 10 }] }));
    await jalan(gudang, (k) => kirimSJ(k, sj));
    const bid = (await baca("SELECT id FROM surat_jalan_baris WHERE surat_jalan_id = $1", [sj])).rows[0].id;
    await expect(jalan(gudang, (k) => terimaSJ(k, sj, { baris: [] }))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(site, (k) => terimaSJ(k, sj, { baris: [{ barisId: bid, qtyTerima: 9 }] }))).rejects.toThrow(/keterangan selisih/);
    await jalan(site, (k) => terimaSJ(k, sj, { catatan: "1 drum bocor (contoh)", baris: [{ barisId: bid, qtyTerima: 9 }] }));
    const s = await sqlSebagai(admin, "SELECT status FROM surat_jalan WHERE id = $1", [sj]);
    expect(s.rows[0].status).toBe("DITERIMA");
  });
});

describe("Administrasi & aturan", () => {
  it("tidak seorang pun (termasuk Admin) bisa memberi dirinya kewenangan persetujuan", async () => {
    const m2 = await jalan(admin, (k) => buatAkun(k, { loginId: "manajer2.contoh", namaTampil: "Manajer Kedua Contoh", peranDasar: "MANAJEMEN" }));
    expect(m2.passwordSementara).toMatch(/^[a-z]{4}-\d{4}-[a-z]{4}$/);
    await expect(jalan(admin, (k) => tambahPenugasan(k, admin.id, "PO", null))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(mgr, (k) => tambahPenugasan(k, mgr.id, "PO", null))).rejects.toBeInstanceOf(AksesDitolak);
  });
  it("reset password wajib mencatat cara verifikasi; password tidak pernah masuk audit", async () => {
    const target = await id("SELECT id FROM pengguna WHERE login_id = 'timekeeper.demo'");
    await expect(jalan(admin, (k) => resetPassword(k, target, ""))).rejects.toThrow(/verifikasi/);
    const pw = await jalan(admin, (k) => resetPassword(k, target, "Tatap muka, cocokkan kartu karyawan (contoh)"));
    const a = await sqlSebagai(admin, "SELECT coalesce(sebelum::text,'') || coalesce(sesudah::text,'') || coalesce(alasan,'') AS t FROM audit_log WHERE aksi = 'akun.reset_password'");
    expect(a.rows.every((r) => !r.t.includes(pw))).toBe(true);
    const u = await baca("SELECT wajib_ganti_password FROM pengguna WHERE id = $1", [target]);
    expect(u.rows[0].wajib_ganti_password).toBe(true);
  });
  it("versi aturan tidak boleh berlaku surut dan tidak boleh tumpang tindih", async () => {
    await expect(jalan(admin, (k) => ajukanAturan(k, { kodeAturan: "TARIF_CONTOH", nilai: {}, berlakuMulai: "2020-01-01", alasan: "uji" }))).rejects.toThrow(/surut/);
    await jalan(admin, (k) => ajukanAturan(k, { kodeAturan: "TARIF_CONTOH", nilai: { catatan: "contoh" }, berlakuMulai: hari, alasan: "uji" }));
    await expect(jalan(admin, (k) => ajukanAturan(k, { kodeAturan: "TARIF_CONTOH", nilai: {}, berlakuMulai: hari, alasan: "uji" }))).rejects.toThrow(/tumpang tindih/);
  });
  it("hanya Admin yang bisa mengubah pengaturan sistem; perubahan tercatat", async () => {
    const isi = { pilihan: "TOLAK", rujukanKeputusan: "Memo contoh 01", alasan: "Uji perubahan pengaturan", yakin: true };
    await expect(jalan(mgr, (k) => ubahPengaturan(k, "stok_negatif", { ...isi, versi: "" }))).rejects.toBeInstanceOf(AksesDitolak);
    const versi = (await sqlSebagai(admin, "SELECT (extract(epoch FROM diubah_pada) * 1000000)::bigint::text AS v FROM pengaturan WHERE kunci = 'stok_negatif'")).rows[0].v;
    const sebelum = (await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE aksi = 'pengaturan.ubah'")).rows[0].n;
    await jalan(admin, (k) => ubahPengaturan(k, "stok_negatif", { ...isi, versi }));
    const r = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE aksi = 'pengaturan.ubah'");
    expect(r.rows[0].n).toBe(sebelum + 1);
  });
});
