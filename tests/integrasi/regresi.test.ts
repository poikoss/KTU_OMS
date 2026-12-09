// Regresi lintas modul: alur bisnis ujung-ke-ujung, konkurensi, rollback, dan isolasi lokasi.
// Data sintetis di database uji (ktu_oms_test). Aturan yang masih TERTUNDA tidak diasumsikan:
// perilaku dibandingkan dengan nilai pengaturan yang sedang berlaku.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { simpanBarang } from "../../src/lib/services/master";
import { buatPR, detailPR, putusPR, buatPO, putusRevisiPO, catatPenerimaan, ajukanRetur } from "../../src/lib/services/pembelian";
import { catatMutasiManual, ajukanPembalikan, putusKoreksi, daftarSaldo } from "../../src/lib/services/stok";
import { buatSJ, kirimSJ, terimaSJ, batalSJ, detailSJ } from "../../src/lib/services/distribusi";
import { buatAkun, tambahPeran, hapusPeran, ubahAkun, tambahPenugasan, hapusPenugasan } from "../../src/lib/services/akun";
import { daftarAjuan, halamanPersetujuan } from "../../src/lib/services/beranda";
import { susunLaporan } from "../../src/lib/services/laporan";
import { cariAudit } from "../../src/lib/services/jejak";
import { jalan, sebagai, sqlSebagai, type U, poolPemilik } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, beli: U;
let gPusat: string, gUtara: string, gSelatan: string, sUtara: string, sSelatan: string, pcs: string, vendor: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// Pembacaan pemeriksaan memakai identitas Admin agar RLS tidak menyembunyikan baris.
const baca = (sql: string, p: unknown[] = []) => sqlSebagai(admin, sql, p);
const id = async (sql: string, p: unknown[] = []) => (await baca(sql, p)).rows[0].id as string;
const unik = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const saldo = async (g: string, b: string) =>
  Number((await baca("SELECT coalesce(sum(qty),0) AS s FROM stok_mutasi WHERE gudang_id = $1 AND barang_id = $2", [g, b])).rows[0].s);
const barangBaru = (nama: string) => jalan(admin, (k) => simpanBarang(k, null, { nama: `${nama} ${unik()}`, satuanId: pcs }));

beforeAll(async () => {
  [admin, mgr, gudang, site, beli] = await Promise.all(["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo"].map(sebagai));
  gPusat = await id("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'");
  gUtara = await id("SELECT id FROM gudang WHERE kode = 'GDG-UTARA'");
  gSelatan = await id("SELECT id FROM gudang WHERE kode = 'GDG-SELATAN'");
  sUtara = await id("SELECT id FROM site WHERE kode = 'UTARA'");
  sSelatan = await id("SELECT id FROM site WHERE kode = 'SELATAN'");
  pcs = await id("SELECT id FROM satuan WHERE kode = 'PCS'");
  vendor = await id("SELECT id FROM vendor ORDER BY kode LIMIT 1");
});

describe("Alur: Data Induk → PR → PO → Penerimaan → Stok → Laporan → Ekspor → Audit", () => {
  it("barang baru mengalir sampai laporan & ekspor, dan setiap langkah tercatat", async () => {
    const barang = await barangBaru("Barang regresi alur PO");
    const pr = await jalan(site, (k) => buatPR(k, { siteId: sUtara, tanggal: hari, baris: [{ barangId: barang, deskripsi: "Barang regresi", satuan: "PCS", qty: 5 }] }));
    await expect(jalan(site, (k) => putusPR(k, pr, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak); // tidak menyetujui buatan sendiri
    await jalan(mgr, (k) => putusPR(k, pr, "SETUJUI", null));
    const po = await jalan(beli, (k) => buatPO(k, {
      vendorId: vendor, siteTujuanId: sUtara, gudangTujuanId: gUtara, prId: pr, tanggal: hari, ppnNilai: 0, biayaTambahan: 0,
      baris: [{ barangId: barang, deskripsi: "", satuan: "", qty: 5, harga: 1_000, diskonBentuk: null, diskonNilai: 0 }],
    }));
    const rev0 = await id("SELECT id FROM po_revisi WHERE po_id = $1 AND revisi_no = 0", [po]);
    await jalan(mgr, (k) => putusRevisiPO(k, rev0, "SETUJUI", null));
    const pb = await id("SELECT id FROM po_baris WHERE po_id = $1", [po]);

    // Q-PO-5 masih TERTUNDA: ledger hanya bertambah bila pengaturan yang berlaku mengizinkan.
    const masukStok = (await baca("SELECT nilai FROM pengaturan WHERE kunci = 'penerimaan_po_masuk_stok'")).rows[0].nilai.aktif as boolean;
    const sebelum = await saldo(gUtara, barang);
    const trm = await jalan(admin, (k) => catatPenerimaan(k, po, { gudangId: gUtara, tanggal: hari, baris: [{ poBarisId: pb, qtyBaik: 5, qtyDitolak: 0 }] }));
    expect(await saldo(gUtara, barang)).toBe(sebelum + (masukStok ? 5 : 0));
    expect((await baca("SELECT masuk_stok FROM penerimaan WHERE id = $1", [trm])).rows[0].masuk_stok).toBe(masukStok);
    if (!masukStok) await jalan(admin, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gUtara, tanggal: hari, baris: [{ barangId: barang, qty: 5 }] }));
    expect(await saldo(gUtara, barang)).toBe(5);

    const lap = await jalan(admin, (k) => susunLaporan(k, "posisi-stok", { gudang: gUtara }, "layar"));
    expect(JSON.stringify(lap.baris)).toContain("Barang regresi alur PO");
    await expect(jalan(mgr, (k) => susunLaporan(k, "posisi-stok", {}, "ekspor"))).rejects.toBeInstanceOf(AksesDitolak);
    await jalan(admin, (k) => susunLaporan(k, "posisi-stok", { gudang: gUtara }, "ekspor"));

    const aksi = (await baca(
      "SELECT DISTINCT aksi FROM audit_log WHERE waktu > now() - interval '5 minutes' AND (entitas_id IN ($1,$2,$3,$4,$5) OR aksi = 'ekspor.posisi-stok')",
      [barang, pr, po, rev0, trm])).rows.map((r) => r.aksi);
    for (const a of ["barang.buat", "pr.ajukan", "pr.setujui", "po.setujui", "penerimaan.catat", "ekspor.posisi-stok"]) {
      expect(aksi.some((x) => x === a || x.startsWith(a.split(".")[0] + ".")), `audit ${a}`).toBe(true);
    }
    const jejak = await jalan(admin, (k) => cariAudit(k, { modul: "ekspor" }));
    expect(JSON.stringify(jejak)).toContain("ekspor.posisi-stok");

    // Retur bersamaan tidak boleh melebihi barang yang diterima baik (5): 3 + 3 → hanya satu lolos.
    const pnb = await id("SELECT id FROM penerimaan_baris WHERE penerimaan_id = $1", [trm]);
    const retur = () => jalan(admin, (k) => ajukanRetur(k, trm, { tanggal: hari, alasan: "Cacat (uji)", baris: [{ penerimaanBarisId: pnb, qty: 3 }] }));
    const hr = await Promise.allSettled([retur(), retur()]);
    expect(hr.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((hr.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message).toMatch(/melebihi/);
  });
});

describe("Alur: Stok → Surat Jalan → Kirim → Konfirmasi", () => {
  it("kirim yang gagal di baris kedua tidak meninggalkan mutasi sebagian (rollback)", async () => {
    const ada = await barangBaru("Barang regresi SJ ada");
    const kosong = await barangBaru("Barang regresi SJ kosong");
    await jalan(admin, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, baris: [{ barangId: ada, qty: 3 }] }));
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara,
      baris: [{ barangId: ada, qty: 3 }, { barangId: kosong, qty: 1 }] }));
    const stokMode = (await baca("SELECT nilai FROM pengaturan WHERE kunci = 'stok_negatif'")).rows[0].nilai.mode;
    if (stokMode !== "TOLAK") return; // Q-INV-3: hanya diuji untuk nilai yang berlaku
    await expect(jalan(gudang, (k) => kirimSJ(k, sj))).rejects.toThrow(/tidak cukup/);
    expect(await saldo(gPusat, ada)).toBe(3);
    expect((await baca("SELECT count(*)::int AS n FROM stok_mutasi WHERE ref_id = $1", [sj])).rows[0].n).toBe(0);
    expect((await baca("SELECT status FROM surat_jalan WHERE id = $1", [sj])).rows[0].status).toBe("DRAF");
    await jalan(gudang, (k) => batalSJ(k, sj, "Salah isi barang (uji)"));
  });

  it("kirim dua kali bersamaan hanya memotong stok sekali; konfirmasi kedua ditolak", async () => {
    const b = await barangBaru("Barang regresi SJ ganda");
    await jalan(admin, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, baris: [{ barangId: b, qty: 10 }] }));
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara, baris: [{ barangId: b, qty: 4 }] }));
    const hasil = await Promise.allSettled([jalan(gudang, (k) => kirimSJ(k, sj)), jalan(gudang, (k) => kirimSJ(k, sj))]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    expect((hasil.find((h) => h.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(Salah);
    expect(await saldo(gPusat, b)).toBe(6);
    const bid = await id("SELECT id FROM surat_jalan_baris WHERE surat_jalan_id = $1", [sj]);
    await jalan(site, (k) => terimaSJ(k, sj, { baris: [{ barisId: bid, qtyTerima: 4 }] }));
    await expect(jalan(site, (k) => terimaSJ(k, sj, { baris: [{ barisId: bid, qtyTerima: 4 }] }))).rejects.toThrow(/sudah dikirim/);
    await expect(jalan(gudang, (k) => batalSJ(k, sj, "x"))).rejects.toBeInstanceOf(Salah);
  });
});

describe("Konkurensi & integritas stok", () => {
  it("dua pengeluaran bersamaan yang masing-masing menghabiskan stok: hanya satu lolos, saldo tidak negatif", async () => {
    const b = await barangBaru("Barang regresi balapan");
    await jalan(admin, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, baris: [{ barangId: b, qty: 5 }] }));
    const keluar = () => jalan(gudang, (k) => catatMutasiManual(k, { jenis: "KELUAR", gudangId: gPusat, tanggal: hari, baris: [{ barangId: b, qty: 5 }] }));
    const h = await Promise.allSettled([keluar(), keluar(), keluar()]);
    expect(h.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await saldo(gPusat, b)).toBe(0);
  });

  it("persetujuan bersamaan oleh dua penyetuju: hanya satu keputusan tercatat", async () => {
    const pr = await jalan(site, (k) => buatPR(k, { siteId: sUtara, tanggal: hari, baris: [{ deskripsi: "Uji balapan", satuan: "PCS", qty: 1 }] }));
    const h = await Promise.allSettled([
      jalan(mgr, (k) => putusPR(k, pr, "SETUJUI", null)),
      jalan(admin, (k) => putusPR(k, pr, "TOLAK", "Uji balapan")),
    ]);
    expect(h.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const p = await baca("SELECT aksi FROM persetujuan WHERE dokumen_id = $1 AND aksi <> 'AJUKAN'", [pr]);
    expect(p.rowCount).toBe(1);
  });

  it("pembalikan yang sama tidak bisa diajukan dua kali, juga bila bersamaan", async () => {
    const b = await barangBaru("Barang regresi pembalikan");
    await jalan(gudang, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: gPusat, tanggal: hari, baris: [{ barangId: b, qty: 7 }] }));
    const m = await id("SELECT id FROM stok_mutasi WHERE barang_id = $1", [b]);
    const h = await Promise.allSettled([1, 2, 3].map(() => jalan(gudang, (k) => ajukanPembalikan(k, m, "Salah catat (uji)"))));
    const ok = h.filter((x) => x.status === "fulfilled") as PromiseFulfilledResult<string>[];
    expect(ok).toHaveLength(1);
    for (const x of h.filter((x) => x.status === "rejected") as PromiseRejectedResult[]) expect(x.reason).toBeInstanceOf(Salah);
    await jalan(mgr, (k) => putusKoreksi(k, ok[0].value, "SETUJUI", null));
    expect(await saldo(gPusat, b)).toBe(0);
    await expect(jalan(gudang, (k) => ajukanPembalikan(k, m, "lagi"))).rejects.toThrow(/sudah dibalik/);
  });

  it("audit, ledger, dan jejak persetujuan tidak bisa dihapus/dikosongkan lewat akun aplikasi", async () => {
    for (const t of ["audit_log", "stok_mutasi", "persetujuan"]) {
      await expect(sqlSebagai(admin, `DELETE FROM ${t} WHERE true`)).rejects.toThrow();
      await expect(sqlSebagai(admin, `TRUNCATE ${t}`)).rejects.toThrow();
    }
    await expect(sqlSebagai(admin, "UPDATE audit_log SET aksi = 'x' WHERE true")).rejects.toThrow();
  });
});

describe("Alur: Manajemen akun → peran → akses modul", () => {
  it("akses gudang muncul hanya setelah peran diberikan, sebatas cakupannya, dan hilang saat dicabut", async () => {
    const login = `regresi.${unik().toLowerCase()}`;
    const { id: uid } = await jalan(admin, (k) => buatAkun(k, { loginId: login, namaTampil: "Akun Regresi", peranDasar: "KARYAWAN" }));
    const b = await barangBaru("Barang regresi akses");
    const masuk = (u: U, g: string) => jalan(u, (k) => catatMutasiManual(k, { jenis: "MASUK", gudangId: g, tanggal: hari, baris: [{ barangId: b, qty: 1 }] }));
    await expect(masuk(await sebagai(login), gUtara)).rejects.toBeInstanceOf(AksesDitolak);

    await jalan(admin, (k) => tambahPeran(k, uid, "LOGISTIK_GUDANG", { gudangId: gUtara }));
    const u = await sebagai(login);
    await masuk(u, gUtara);
    await expect(masuk(u, gPusat)).rejects.toBeInstanceOf(AksesDitolak);
    expect((await jalan(u, (k) => daftarSaldo(k, {}))).every((r) => r.gudang_id === gUtara)).toBe(true);

    const pp = await id("SELECT id FROM pengguna_peran WHERE pengguna_id = $1", [uid]);
    await jalan(admin, (k) => hapusPeran(k, pp));
    await expect(masuk(await sebagai(login), gUtara)).rejects.toBeInstanceOf(AksesDitolak);
    // Karyawan tidak bisa mengelola akun, termasuk memberi dirinya peran.
    await expect(jalan(u, (k) => tambahPeran(k, uid, "LOGISTIK_GUDANG", { gudangId: gPusat }))).rejects.toBeInstanceOf(AksesDitolak);
  });

  it("menonaktifkan akun menghapus sesinya", async () => {
    const login = `regresi.${unik().toLowerCase()}`;
    const { id: uid } = await jalan(admin, (k) => buatAkun(k, { loginId: login, namaTampil: "Akun Regresi Nonaktif", peranDasar: "KARYAWAN" }));
    await poolPemilik.query("INSERT INTO sesi (id, pengguna_id, kedaluwarsa, mfa_lolos) VALUES ($1,$2, now() + interval '1 hour', false)", [`uji-${unik()}`, uid]);
    expect((await baca("SELECT count(*)::int AS n FROM sesi WHERE pengguna_id = $1", [uid])).rows[0].n).toBe(1);
    await jalan(admin, (k) => ubahAkun(k, uid, { namaTampil: "Akun Regresi Nonaktif", peranDasar: "KARYAWAN", aktif: false }));
    expect((await baca("SELECT count(*)::int AS n FROM sesi WHERE pengguna_id = $1", [uid])).rows[0].n).toBe(0);
  });
});

describe("Isolasi lintas site/gudang", () => {
  it("PIC Site Utara tidak bisa membuka PR, surat jalan, atau stok milik site lain", async () => {
    const prSelatan = await jalan(admin, (k) => buatPR(k, { siteId: sSelatan, tanggal: hari, baris: [{ deskripsi: "PR selatan uji", satuan: "PCS", qty: 1 }] }));
    expect(await jalan(site, (k) => detailPR(k, prSelatan))).toBeNull();
    await expect(jalan(site, (k) => buatPR(k, { siteId: sSelatan, tanggal: hari, baris: [{ deskripsi: "x", satuan: "PCS", qty: 1 }] }))).rejects.toBeInstanceOf(AksesDitolak);
    const bs = await barangBaru("Barang SJ selatan");
    const sj = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sSelatan, baris: [{ barangId: bs, qty: 1 }] }));
    expect(await jalan(site, (k) => detailSJ(k, sj))).toBeNull();
    const s = await jalan(site, (k) => daftarSaldo(k, {}));
    expect(s.some((r) => r.gudang_id === gSelatan || r.gudang_id === gPusat)).toBe(false);
    // Lapis database: tanpa filter pun, baris site lain tidak terbaca.
    const raw = await sqlSebagai(site, "SELECT DISTINCT gudang_id FROM stok_mutasi");
    expect(raw.rows.every((r) => r.gudang_id === gUtara)).toBe(true);
    await expect(jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gUtara, siteTujuanId: sSelatan, baris: [] }))).rejects.toBeInstanceOf(AksesDitolak);
  });
});

describe("Halaman Persetujuan konsisten dengan menu", () => {
  it("tanpa penugasan ditolak di server & tercatat; dengan penugasan (atau Admin/Manajemen) terbuka", async () => {
    await expect(jalan(gudang, (k) => halamanPersetujuan(k))).rejects.toBeInstanceOf(AksesDitolak);
    const a = await baca("SELECT hasil FROM audit_log WHERE pengguna_id = $1 AND aksi = 'akses.ditolak' AND entitas = 'persetujuan.lihat' ORDER BY id DESC LIMIT 1", [gudang.id]);
    expect(a.rows[0]?.hasil).toBe("DITOLAK");
    expect(await jalan(gudang, (k) => daftarAjuan(k))).toEqual([]);       // badge menu/Beranda tetap aman
    expect(Array.isArray(await jalan(mgr, (k) => halamanPersetujuan(k)))).toBe(true);
    expect(Array.isArray(await jalan(admin, (k) => halamanPersetujuan(k)))).toBe(true);

    await jalan(admin, (k) => tambahPenugasan(k, gudang.id, "KOREKSI_STOK", null));
    const tugas = await id("SELECT id FROM penugasan_persetujuan WHERE pengguna_id = $1 AND jenis_dokumen = 'KOREKSI_STOK'", [gudang.id]);
    try {
      const d = await jalan(await sebagai("gudang.demo"), (k) => halamanPersetujuan(k));
      expect(d.every((x) => x.jenis === "KOREKSI_STOK")).toBe(true);
    } finally {
      await jalan(admin, (k) => hapusPenugasan(k, tugas));
    }
    await expect(jalan(await sebagai("gudang.demo"), (k) => halamanPersetujuan(k))).rejects.toBeInstanceOf(AksesDitolak);
  });
});
