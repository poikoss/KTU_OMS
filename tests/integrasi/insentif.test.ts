// Modul insentif: struktur saja. Perhitungan TIDAK aktif (Q-INC). Uji cakupan site, RLS, dan kekekalan catatan.
import { beforeAll, describe, expect, it } from "vitest";
import { AksesDitolak, Salah } from "../../src/lib/galat";
import { navUntuk } from "../../src/lib/navigasi";
import { PERHITUNGAN_AKTIF, ajukanAturan, ajukanKoreksiRitase, ajukanTutupPeriode, buatPeriode, detailPeriode, putusTutupPeriode, catatRitase, daftarAturan, daftarRitase, detailRitase, pilihanRitase, putusAturan, putusKoreksiRitase } from "../../src/lib/services/insentif";
import { daftarAjuan } from "../../src/lib/services/beranda";
import { daftarPengaturan, ubahPengaturan } from "../../src/lib/services/pengaturan";
import { jalan, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, tk: U, gudang: U;
let sUtara: string, sSelatan: string, driver: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const baca = (sql: string, p: unknown[] = []) => sqlSebagai(admin, sql, p);
const ritase = (u: U, siteId: string, unit: string, extra: Partial<Parameters<typeof catatRitase>[1]> = {}) =>
  jalan(u, (k) => catatRitase(k, { tanggal: hari, siteId, driverKaryawanId: driver, unit, jumlahRit: 3, jamKerja: 8, ...extra }));

beforeAll(async () => {
  [admin, mgr, tk, gudang] = await Promise.all(["admin.demo", "manajemen.demo", "timekeeper.demo", "gudang.demo"].map(sebagai));
  sUtara = (await baca("SELECT id FROM site WHERE kode = 'UTARA'")).rows[0].id;
  sSelatan = (await baca("SELECT id FROM site WHERE kode = 'SELATAN'")).rows[0].id;
  driver = (await baca("SELECT id FROM karyawan WHERE status_aktif = 'AKTIF' ORDER BY nama LIMIT 1")).rows[0].id;
});

describe("Insentif Driver", () => {
  it("perhitungan tetap nonaktif; menu tampil sesuai izin", () => {
    expect(PERHITUNGAN_AKTIF).toBe(false);
    const ada = (u: U) => navUntuk(u).some((g) => g.item.some((i) => i.href === "/insentif"));
    expect([ada(admin), ada(mgr), ada(tk), ada(gudang)]).toEqual([true, true, true, false]);
  });

  it("timekeeper mencatat ritase hanya di site-nya; pilihan site ikut cakupan", async () => {
    const p = await jalan(tk, (k) => pilihanRitase(k));
    expect(p.site.map((s) => s.id)).toEqual([sUtara]);
    await ritase(tk, sUtara, "UJI-TK-1");
    await expect(ritase(tk, sSelatan, "UJI-TK-2")).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(gudang, (k) => pilihanRitase(k))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(ritase(tk, sUtara, "x", { driverKaryawanId: null })).rejects.toThrow(/Pilih driver/);
    await expect(ritase(tk, sUtara, "x", { jumlahRit: 2.5 })).rejects.toBeInstanceOf(Salah);
  });

  it("RLS: timekeeper hanya melihat ritase site-nya, juga lewat SQL langsung; tidak bisa menyisipkan ke site lain", async () => {
    await ritase(admin, sSelatan, "UJI-ADM-SEL");
    const lihat = await jalan(tk, (k) => daftarRitase(k, {}));
    expect(lihat.length).toBeGreaterThan(0);
    expect(lihat.every((r) => r.site_id === sUtara)).toBe(true);
    expect((await sqlSebagai(tk, "SELECT DISTINCT site_id FROM ritase")).rows.map((r) => r.site_id)).toEqual([sUtara]);
    expect((await jalan(mgr, (k) => daftarRitase(k, {}))).some((r) => r.site_id === sSelatan)).toBe(true);
    await expect(sqlSebagai(tk, "INSERT INTO ritase (tanggal, site_id, driver_karyawan_id, unit, jumlah_rit, dibuat_oleh) VALUES (current_date,$1,$2,'X',1,$3)",
      [sSelatan, driver, tk.id])).rejects.toThrow();
    await expect(sqlSebagai(tk, "SELECT 1 FROM ritase", [])).resolves.toBeTruthy();
    await expect(jalan(gudang, (k) => daftarRitase(k, {}))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(tk, (k) => daftarRitase(k, { dari: "2026-12-31", sampai: "2026-01-01" }))).rejects.toThrow(/sesudah/);
  });

  it("ritase tidak bisa diubah atau dihapus, termasuk oleh Admin", async () => {
    await expect(sqlSebagai(admin, "UPDATE ritase SET jumlah_rit = 99 WHERE true")).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM ritase WHERE true")).rejects.toThrow();
  });

  it("versi aturan: maker-checker, nilai tersembunyi tanpa izin harga, isi terkunci setelah diajukan", async () => {
    const id = await jalan(admin, (k) => ajukanAturan(k, { kodeAturan: `UJI_ATURAN_${Date.now()}`, nilai: { contoh: 1 }, berlakuMulai: hari, alasan: "Uji struktur (bukan tarif KTU)" }));
    const milikAdmin = (await jalan(admin, (k) => daftarAturan(k))).find((a) => a.id === id)!;
    expect(milikAdmin.bolehPutus).toBe(false);
    expect((await jalan(mgr, (k) => daftarAturan(k))).find((a) => a.id === id)!.bolehPutus).toBe(true);
    expect((await jalan(tk, (k) => daftarAturan(k))).find((a) => a.id === id)!.nilai).toBeNull();
    await expect(sqlSebagai(admin, "UPDATE aturan_versi SET nilai = '{\"contoh\":2}' WHERE id = $1", [id])).rejects.toThrow();
    await expect(jalan(admin, (k) => putusAturan(k, id, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    await jalan(mgr, (k) => putusAturan(k, id, "SETUJUI", null));
    await expect(sqlSebagai(admin, "UPDATE aturan_versi SET status = 'DITOLAK' WHERE id = $1", [id])).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM aturan_versi WHERE id = $1", [id])).rejects.toThrow();
  });

  it("periode hanya dibuat Admin dan tidak bisa diubah", async () => {
    await expect(jalan(mgr, (k) => buatPeriode(k, { kode: "UJI-X", mulai: hari, selesai: hari }))).rejects.toBeInstanceOf(AksesDitolak);
    await jalan(admin, (k) => buatPeriode(k, { kode: `UJI-${Date.now() % 1e8}`, mulai: hari, selesai: hari }));
    await expect(sqlSebagai(admin, "UPDATE insentif_periode SET selesai = selesai + 1 WHERE true")).rejects.toThrow();
  });
});

describe("Koreksi ritase", () => {
  const ubah = (u: U, id: string, extra: Record<string, unknown> = {}) => jalan(u, (k) => ajukanKoreksiRitase(k, id,
    { jenis: "UBAH", alasan: "Salah hitung rit (uji)", tanggal: hari, driverKaryawanId: driver, unit: "UJI-KOR", jumlahRit: 5, jamKerja: 8, ...extra }));
  const status = async (u: U, id: string) => (await jalan(u, (k) => detailRitase(k, id)))!.status_ritase;

  it("ubah: diajukan → disetujui orang lain → asli DIGANTI, pengganti berlaku; catatan asli tidak berubah", async () => {
    const asli = await ritase(tk, sUtara, "UJI-KOR");
    await expect(ubah(tk, asli, { jumlahRit: 3 })).rejects.toThrow(/Tidak ada nilai yang berubah/);
    await expect(jalan(gudang, (k) => ajukanKoreksiRitase(k, asli, { jenis: "BATAL", alasan: "x" }))).rejects.toBeInstanceOf(AksesDitolak);
    const kid = await ubah(tk, asli);
    expect(await status(tk, asli)).toBe("KOREKSI_DIAJUKAN");
    await expect(ubah(tk, asli, { jumlahRit: 6 })).rejects.toThrow(/menunggu persetujuan/);
    await expect(jalan(tk, (k) => putusKoreksiRitase(k, kid, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(await sebagai("hr.demo"), (k) => putusKoreksiRitase(k, kid, "SETUJUI", null))).rejects.toThrow(/belum ditugaskan/);
    expect((await jalan(mgr, (k) => daftarAjuan(k))).some((a) => a.id === kid && a.bolehPutus)).toBe(true);   // Manajemen demo ditugaskan (seed)
    expect((await jalan(admin, (k) => daftarAjuan(k))).some((a) => a.jenis === "KOREKSI_RITASE" && a.id === kid && a.bolehPutus && a.href === `/insentif/ritase/${asli}`)).toBe(true);

    await jalan(admin, (k) => putusKoreksiRitase(k, kid, "SETUJUI", null));
    expect(await status(tk, asli)).toBe("DIGANTI");
    const d = (await jalan(tk, (k) => detailRitase(k, asli)))!;
    const g = (await baca("SELECT * FROM ritase WHERE menggantikan_id = $1", [asli])).rows[0];
    expect(d.pengganti_id).toBe(g.id);
    expect([g.jumlah_rit, g.koreksi_id, g.dibuat_oleh]).toEqual([5, kid, admin.id]);
    expect(Number((await baca("SELECT jumlah_rit FROM ritase WHERE id = $1", [asli])).rows[0].jumlah_rit)).toBe(3);
    expect(await status(tk, g.id)).toBe("BERLAKU");
    await expect(ubah(tk, asli, { jumlahRit: 7 })).rejects.toThrow(/sudah dibatalkan atau diganti/);
    const aksi = (await baca("SELECT aksi FROM audit_log WHERE entitas_id IN ($1,$2)", [asli, g.id])).rows.map((r) => r.aksi);
    expect(aksi).toEqual(expect.arrayContaining(["ritase.catat", "ritase.koreksi.ajukan", "ritase.koreksi.terapkan"]));
  });

  it("batal oleh Manajemen (penugasan demo); ditolak = tetap berlaku; ditolak = tetap berlaku; pengajuan bersamaan hanya satu", async () => {
    const a = await ritase(tk, sUtara, "UJI-BTL");
    const tolak = await jalan(tk, (k) => ajukanKoreksiRitase(k, a, { jenis: "BATAL", alasan: "Uji tolak" }));
    await expect(jalan(admin, (k) => putusKoreksiRitase(k, tolak, "TOLAK", null))).rejects.toThrow(/alasan/);
    await jalan(admin, (k) => putusKoreksiRitase(k, tolak, "TOLAK", "Ritase benar"));
    expect(await status(tk, a)).toBe("BERLAKU");

    const h = await Promise.allSettled([1, 2, 3].map(() => jalan(tk, (k) => ajukanKoreksiRitase(k, a, { jenis: "BATAL", alasan: "Dobel catat (uji)" }))));
    const ok = h.filter((x) => x.status === "fulfilled") as PromiseFulfilledResult<string>[];
    expect(ok).toHaveLength(1);

    await jalan(mgr, (k) => putusKoreksiRitase(k, ok[0].value, "SETUJUI", null));
    expect(await status(tk, a)).toBe("DIBATALKAN");
    expect((await baca("SELECT count(*)::int AS n FROM ritase WHERE menggantikan_id = $1", [a])).rows[0].n).toBe(0);
  });

  it("lapis database: isi koreksi terkunci, tidak bisa memutus sendiri, tidak bisa menyisipkan pengganti palsu, cakupan site", async () => {
    const a = await ritase(tk, sUtara, "UJI-DB");
    const kid = await jalan(tk, (k) => ajukanKoreksiRitase(k, a, { jenis: "BATAL", alasan: "Uji lapis DB" }));
    await expect(sqlSebagai(admin, "UPDATE koreksi_ritase SET alasan = 'diubah' WHERE id = $1", [kid])).rejects.toThrow();
    await expect(sqlSebagai(admin, "DELETE FROM koreksi_ritase WHERE id = $1", [kid])).rejects.toThrow();
    const r = await sqlSebagai(tk, "UPDATE koreksi_ritase SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [kid, tk.id]);
    expect(r.rowCount).toBe(0);                                      // pembuat tidak bisa memutus sendiri (RLS)
    await expect(sqlSebagai(tk, "INSERT INTO ritase (tanggal, site_id, driver_karyawan_id, unit, jumlah_rit, dibuat_oleh, menggantikan_id, koreksi_id) VALUES (current_date,$1,$2,'X',9,$3,$4,$5)",
      [sUtara, driver, tk.id, a, kid])).rejects.toThrow();
    const sel = await ritase(admin, sSelatan, "UJI-SEL-KOR");
    await jalan(admin, (k) => ajukanKoreksiRitase(k, sel, { jenis: "BATAL", alasan: "Uji cakupan" }));
    expect((await sqlSebagai(tk, "SELECT count(*)::int AS n FROM koreksi_ritase WHERE site_id = $1", [sSelatan])).rows[0].n).toBe(0);
    expect(await jalan(tk, (k) => detailRitase(k, sel))).toBeNull();
    await expect(jalan(tk, (k) => ajukanKoreksiRitase(k, sel, { jenis: "BATAL", alasan: "x" }))).rejects.toThrow();
  });
});

describe("Batas waktu pengajuan koreksi ritase", () => {
  const lalu = (n: number) => { const d = new Date(`${hari}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const versi = async () => (await jalan(admin, (k) => daftarPengaturan(k))).pengaturan.find((p) => p.kunci === "batas_koreksi_ritase")!;
  const atur = async (pilihan: string, angka?: string | null, u = admin) => jalan(u, async (k) => ubahPengaturan(k, "batas_koreksi_ritase", {
    pilihan, angka, rujukanKeputusan: "MEMO-UJI-01", alasan: "Uji batas koreksi ritase (sintetis)", versi: (await versi()).versi, yakin: true }));
  const batal = (id: string) => jalan(tk, (k) => ajukanKoreksiRitase(k, id, { jenis: "BATAL", alasan: "Uji batas" }));

  it("nilai awal tanpa batas (SEMENTARA): ritase lama tetap bisa dikoreksi", async () => {
    const p = await versi();
    expect([p.pilihan, p.angka, p.status]).toEqual(["TANPA_BATAS", null, "SEMENTARA"]);
    const lama = await ritase(tk, sUtara, "UJI-BATAS-LAMA", { tanggal: lalu(400) });
    await batal(lama);
    expect((await jalan(tk, (k) => detailRitase(k, lama)))!.batasHari).toBeNull();
  });

  it("Admin menetapkan N hari: validasi angka, Manajemen ditolak, batas inklusif, pengajuan lama tetap bisa diputus", async () => {
    const menunggu = await ritase(tk, sUtara, "UJI-BATAS-MENUNGGU", { tanggal: lalu(10) });
    const kid = await batal(menunggu);                                    // diajukan sebelum batas ditetapkan
    await expect(atur("HARI", "3", mgr)).rejects.toBeInstanceOf(AksesDitolak);
    for (const salah of ["", "-1", "2.5", "367", "tiga"]) await expect(atur("HARI", salah)).rejects.toThrow(/bilangan bulat 0–366/);
    await atur("HARI", "3");
    const p = await versi();
    expect([p.pilihan, p.angka, p.status, p.rujukanKeputusan]).toEqual(["HARI", 3, "DIKONFIRMASI", "MEMO-UJI-01"]);
    await expect(atur("HARI", "3")).rejects.toThrow(/Tidak ada perubahan/);  // urutan kunci jsonb tidak mengecoh

    const tepat = await ritase(tk, sUtara, "UJI-BATAS-3", { tanggal: lalu(3) });
    const lewat = await ritase(tk, sUtara, "UJI-BATAS-4", { tanggal: lalu(4) });
    await batal(tepat);
    await expect(batal(lewat)).rejects.toThrow(/Batas pengajuan koreksi \(3 hari sejak tanggal ritase\) sudah lewat; ritase ini berumur 4 hari/);
    const d = (await jalan(tk, (k) => detailRitase(k, lewat)))!;
    expect([d.batasHari, d.umurHari, d.lewatBatas, d.bolehAjukan]).toEqual([3, 4, true, false]);
    await jalan(mgr, (k) => putusKoreksiRitase(k, kid, "SETUJUI", null));   // batas hanya untuk pengajuan baru
    expect((await jalan(tk, (k) => detailRitase(k, menunggu)))!.status_ritase).toBe("DIBATALKAN");
    const a = await baca("SELECT sebelum, sesudah FROM audit_log WHERE aksi = 'pengaturan.ubah' AND entitas_id = 'batas_koreksi_ritase' ORDER BY id DESC LIMIT 1");
    expect(a.rows[0].sesudah.nilai).toEqual({ mode: "HARI", hari: 3 });
    expect(a.rows[0].sebelum.nilai).toEqual({ mode: "TANPA_BATAS" });
  });

  it("nilai pengaturan tidak dikenali → koreksi ditolak (gagal tertutup); kembali tanpa batas", async () => {
    const r = await ritase(tk, sUtara, "UJI-BATAS-RUSAK");
    await sqlSebagai(admin, "UPDATE pengaturan SET nilai = '{\"mode\":\"HARI\",\"hari\":\"x\"}', diubah_oleh = $1, diubah_pada = clock_timestamp() WHERE kunci = 'batas_koreksi_ritase'", [admin.id]);
    await expect(batal(r)).rejects.toThrow(/tidak dikenali/);
    const d = (await jalan(tk, (k) => detailRitase(k, r)))!;
    expect([d.batasHari, d.bolehAjukan]).toEqual([-1, false]);
    await atur("TANPA_BATAS");
    await batal(r);
  });
});

describe("Periode insentif: penutupan dan kaitan dengan koreksi ritase", () => {
  const periode = async (kode: string, mulai: string, selesai: string) => {
    await jalan(admin, (k) => buatPeriode(k, { kode, mulai, selesai }));
    return (await baca("SELECT id FROM insentif_periode WHERE kode = $1", [kode])).rows[0].id as string;
  };
  const versiKaitan = async () => (await jalan(admin, (k) => daftarPengaturan(k))).pengaturan.find((p) => p.kunci === "koreksi_ritase_periode")!;
  const kaitan = async (pilihan: string) => jalan(admin, async (k) => ubahPengaturan(k, "koreksi_ritase_periode", {
    pilihan, rujukanKeputusan: "MEMO-UJI-02", alasan: "Uji kaitan periode (sintetis)", versi: (await versiKaitan()).versi, yakin: true }));
  const batal = (id: string) => jalan(tk, (k) => ajukanKoreksiRitase(k, id, { jenis: "BATAL", alasan: "Uji periode" }));
  let jan: string, feb: string, mar: string;

  it("periode tidak boleh tumpang tindih (layanan & database)", async () => {
    jan = await periode("UJI-2020-01", "2020-01-01", "2020-01-31");
    feb = await periode("UJI-2020-02", "2020-02-01", "2020-02-29");
    mar = await periode("UJI-2020-03", "2020-03-01", "2020-03-31");
    await expect(jalan(admin, (k) => buatPeriode(k, { kode: "UJI-SILANG", mulai: "2020-01-15", selesai: "2020-02-10" }))).rejects.toThrow(/tumpang tindih dengan periode UJI-2020-0[12]/);
    await expect(sqlSebagai(admin, "INSERT INTO insentif_periode (kode, mulai, selesai, dibuat_oleh) VALUES ('UJI-SQL','2020-01-31','2020-02-01',$1)", [admin.id])).rejects.toThrow();
  });

  it("penutupan: maker-checker, menunggu koreksi diputus, tidak bisa dibuka lagi, tidak bisa lewat SQL", async () => {
    const r = await ritase(tk, sUtara, "UJI-PER-JAN", { tanggal: "2020-01-10" });
    const kid = await batal(r);
    await expect(jalan(mgr, (k) => ajukanTutupPeriode(k, jan, "x"))).rejects.toBeInstanceOf(AksesDitolak);
    const hariIniPer = (await baca("SELECT id FROM insentif_periode WHERE mulai = $1::date", [hari])).rows[0].id;
    await expect(jalan(admin, (k) => ajukanTutupPeriode(k, hariIniPer, "Terlalu dini"))).rejects.toThrow(/belum berakhir/);
    const t = await jalan(admin, (k) => ajukanTutupPeriode(k, jan, "Periode uji selesai"));
    await expect(jalan(admin, (k) => ajukanTutupPeriode(k, jan, "Lagi"))).rejects.toThrow(/sudah diajukan/);
    await expect(jalan(admin, (k) => putusTutupPeriode(k, t, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);   // pengaju sendiri
    await expect(jalan(await sebagai("hr.demo"), (k) => putusTutupPeriode(k, t, "SETUJUI", null))).rejects.toBeInstanceOf(AksesDitolak);
    const antre = await jalan(mgr, (k) => daftarAjuan(k));
    expect(antre.find((a) => a.id === t)).toMatchObject({ jenis: "TUTUP_PERIODE", bolehPutus: true, href: `/insentif/periode/${jan}` });
    expect(antre.find((a) => a.id === kid)!.judul).toMatch(/periode UJI-2020-01/);
    await expect(jalan(mgr, (k) => putusTutupPeriode(k, t, "SETUJUI", null))).rejects.toThrow(/Masih ada 1 koreksi ritase/);
    expect((await jalan(admin, (k) => detailPeriode(k, jan)))!.koreksiMenunggu).toBe(1);
    await jalan(mgr, (k) => putusKoreksiRitase(k, kid, "TOLAK", "Uji: ritase benar"));
    // Lewat SQL langsung pun periode tidak bisa ditutup tanpa pengajuan yang disetujui.
    await expect(sqlSebagai(mgr, "UPDATE insentif_periode SET status = 'DITUTUP', ditutup_oleh = $2, ditutup_pada = now() WHERE id = $1", [jan, mgr.id])).rejects.toThrow();
    await jalan(mgr, (k) => putusTutupPeriode(k, t, "SETUJUI", null));
    const d = (await jalan(tk, (k) => detailPeriode(k, jan)))!;
    expect([d.status, d.penutup, d.bolehAjukanTutup, d.ritaseBerlaku]).toEqual(["DITUTUP", "Manajer Contoh", false, 1]);
    await expect(sqlSebagai(admin, "UPDATE insentif_periode SET status = 'PERSIAPAN' WHERE id = $1", [jan])).rejects.toThrow(/tidak bisa dibuka lagi/);
    await expect(sqlSebagai(admin, "UPDATE insentif_periode SET selesai = '2020-01-30' WHERE id = $1", [jan])).rejects.toThrow();
    const a = await baca("SELECT login_id FROM audit_log WHERE aksi = 'insentif.periode.tutup' AND entitas_id = $1", [jan]);
    expect(a.rows.map((x) => x.login_id)).toEqual(["manajemen.demo"]);
  });

  it("nilai awal 'tidak dikaitkan': ritase di periode tertutup tetap bisa dicatat dan dikoreksi", async () => {
    expect((await versiKaitan()).pilihan).toBe("TIDAK_DIKAITKAN");
    const r = await ritase(tk, sUtara, "UJI-PER-JAN-2", { tanggal: "2020-01-11" });
    const kid = await batal(r);
    const d = (await jalan(tk, (k) => detailRitase(k, r)))!;
    expect([d.periode?.kode, d.periode?.status, d.terkunci]).toEqual(["UJI-2020-01", "DITUTUP", null]);
    await jalan(mgr, (k) => putusKoreksiRitase(k, kid, "SETUJUI", null));
  });

  it("'terkunci': catat, koreksi, tanggal tujuan, dan persetujuan ditolak; penolakan tetap bisa; juga lewat SQL", async () => {
    const r = await ritase(tk, sUtara, "UJI-PER-JAN-3", { tanggal: "2020-01-12" });
    const menunggu = await batal(r);                                   // diajukan sebelum dikunci
    const rFeb = await ritase(tk, sUtara, "UJI-PER-FEB", { tanggal: "2020-02-05" });
    await kaitan("KUNCI");
    await expect(ritase(tk, sUtara, "UJI-PER-X", { tanggal: "2020-01-20" })).rejects.toThrow(/Periode insentif UJI-2020-01 sudah ditutup/);
    await expect(sqlSebagai(tk, "INSERT INTO ritase (tanggal, site_id, driver_karyawan_id, unit, jumlah_rit, dibuat_oleh) VALUES ('2020-01-20',$1,$2,'X',1,$3)",
      [sUtara, driver, tk.id])).rejects.toThrow(/UJI-2020-01 sudah ditutup/);
    await expect(jalan(mgr, (k) => putusKoreksiRitase(k, menunggu, "SETUJUI", null))).rejects.toThrow(/hanya bisa ditolak/);
    const dJan = (await jalan(tk, (k) => detailRitase(k, r)))!;
    expect(dJan.koreksi[0].terkunci).toBe("UJI-2020-01");
    await jalan(mgr, (k) => putusKoreksiRitase(k, menunggu, "TOLAK", "Periode sudah ditutup"));
    await expect(batal(r)).rejects.toThrow(/tidak bisa dikoreksi/);
    const d = (await jalan(tk, (k) => detailRitase(k, r)))!;
    expect([d.terkunci, d.bolehAjukan]).toEqual(["UJI-2020-01", false]);
    // Ritase Februari (belum ditutup) masih bisa dikoreksi, tapi tidak dipindah ke Januari.
    await expect(jalan(tk, (k) => ajukanKoreksiRitase(k, rFeb, { jenis: "UBAH", alasan: "Pindah tanggal", tanggal: "2020-01-31", driverKaryawanId: driver, unit: "UJI-PER-FEB", jumlahRit: 3, jamKerja: 8 })))
      .rejects.toThrow(/Tanggal baru masuk periode insentif UJI-2020-01/);
    await batal(rFeb);
  });

  it("nilai pengaturan tak dikenali = terkunci (gagal tertutup); kembali ke 'tidak dikaitkan'", async () => {
    await sqlSebagai(admin, "UPDATE pengaturan SET nilai = '{\"mode\":\"???\"}', diubah_oleh = $1, diubah_pada = clock_timestamp() WHERE kunci = 'koreksi_ritase_periode'", [admin.id]);
    await expect(ritase(tk, sUtara, "UJI-PER-Y", { tanggal: "2020-01-21" })).rejects.toThrow(/sudah ditutup/);
    expect((await jalan(tk, (k) => detailPeriode(k, jan)))!.kaitan).toEqual({ mode: "KUNCI", dikenali: false });
    await kaitan("TIDAK_DIKAITKAN");
    await ritase(tk, sUtara, "UJI-PER-Y", { tanggal: "2020-01-21" });
  });

  it("balapan: penutupan disetujui bersamaan dengan pengajuan koreksi → tidak keduanya lolos saat terkunci", async () => {
    await kaitan("KUNCI");
    try {
      const r = await ritase(tk, sUtara, "UJI-PER-MAR", { tanggal: "2020-03-03" });
      const t = await jalan(admin, (k) => ajukanTutupPeriode(k, mar, "Uji balapan"));
      const [a, b] = await Promise.allSettled([jalan(mgr, (k) => putusTutupPeriode(k, t, "SETUJUI", null)), batal(r)]);
      expect([a.status, b.status].filter((x) => x === "fulfilled").length).toBe(1);
      const st = (await baca("SELECT status FROM insentif_periode WHERE id = $1", [mar])).rows[0].status;
      const n = Number((await baca("SELECT count(*) FROM koreksi_ritase WHERE ritase_id = $1", [r])).rows[0].count);
      expect(st === "DITUTUP" ? n : 1).toBe(st === "DITUTUP" ? 0 : n);   // tutup ⇒ tanpa koreksi; koreksi ⇒ belum tutup
    } finally { await kaitan("TIDAK_DIKAITKAN"); }
    expect(feb).toBeTruthy();
  });
});
