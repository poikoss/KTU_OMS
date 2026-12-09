// R1 tahap 2 (migrasi 015): RLS akun/sesi/percobaan login, peran & persetujuan, data induk, insentif,
// baris stok & surat jalan, penomoran. Semua uji di sini memakai SQL LANGSUNG sebagai ktu_app (bukan lewat layanan),
// untuk membuktikan lapis database tetap menolak walau lapis aplikasi dilewati.
import { beforeAll, describe, expect, it } from "vitest";
import { ajukanAturan } from "../../src/lib/services/insentif";
import { ajukanPenyesuaian } from "../../src/lib/services/stok";
import { buatSJ, kirimSJ } from "../../src/lib/services/distribusi";
import { buatAkun, tambahPeran, hapusPeran } from "../../src/lib/services/akun";
import { buatPR } from "../../src/lib/services/pembelian";
import { hashPassword } from "../../src/lib/password";
import { jalan, pool, poolPemilik, sebagai, sqlSebagai, type U } from "../bantu";

let admin: U, mgr: U, gudang: U, site: U, beli: U, tk: U, hr: U;
let gPusat: string, sUtara: string, barang: string, koreksiPusat: string, sjId: string, aturanAdmin: string, akunUji: string;
const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const q = (u: U | null, sql: string, p: unknown[] = []) => sqlSebagai(u, sql, p);
const n = async (u: U | null, sql: string, p: unknown[] = []) => Number((await q(u, sql, p)).rows[0].n);
const pemilik = async (sql: string, p: unknown[] = []) => (await poolPemilik.query(sql, p)).rows;
const DITOLAK = /row-level security|permission denied/;

beforeAll(async () => {
  [admin, mgr, gudang, site, beli, tk, hr] = await Promise.all(
    ["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo", "timekeeper.demo", "hr.demo"].map(sebagai));
  gPusat = (await pemilik("SELECT id FROM gudang WHERE kode = 'GDG-PUSAT'"))[0].id;
  sUtara = (await pemilik("SELECT id FROM site WHERE kode = 'UTARA'"))[0].id;
  barang = (await pemilik("SELECT id FROM barang WHERE aktif ORDER BY kode LIMIT 1"))[0].id;
  koreksiPusat = await jalan(gudang, (k) => ajukanPenyesuaian(k, { gudangId: gPusat, tanggal: hari, alasan: "Uji RLS baris koreksi (contoh)", baris: [{ barangId: barang, qty: 1 }] }));
  await jalan(admin, async (k) => { await k.db.query("SELECT 1"); });
  sjId = await jalan(gudang, (k) => buatSJ(k, { tanggal: hari, gudangAsalId: gPusat, siteTujuanId: sUtara, penerimaNama: "Penerima contoh", baris: [{ barangId: barang, qty: 1 }] }));
  aturanAdmin = await jalan(admin, (k) => ajukanAturan(k, { kodeAturan: `UJI_RLS_${Date.now()}`, nilai: { contoh: 1 }, berlakuMulai: hari, alasan: "Uji RLS (bukan tarif KTU)" }));
  akunUji = (await jalan(admin, (k) => buatAkun(k, { loginId: `uji.rls${Date.now() % 100000}`, namaTampil: "Akun Uji RLS", peranDasar: "KARYAWAN" }))).id;
});

const TABEL_BARU = ["pengguna", "pengguna_peran", "penugasan_persetujuan", "peran_fungsional", "persetujuan", "sesi", "percobaan_login",
  "barang", "barang_kode_lama", "site", "gudang", "satuan", "kategori", "insentif_periode", "aturan_versi",
  "koreksi_stok_baris", "surat_jalan_baris", "nomor_urut"];

describe("katalog: semua tabel ber-RLS, fungsi DEFINER aman", () => {
  it("setiap tabel publik memakai RLS (sejak migrasi 018 termasuk schema_migrasi, yang juga tertutup total bagi ktu_app)", async () => {
    const r = await pemilik(`SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity`);
    expect(r.map((x) => x.relname)).toEqual([]);
    const hak = await pemilik(`SELECT has_table_privilege('ktu_app', 'schema_migrasi', 'SELECT') OR has_table_privilege('ktu_app', 'schema_migrasi', 'INSERT')
      OR has_table_privilege('ktu_app', 'schema_migrasi', 'UPDATE') OR has_table_privilege('ktu_app', 'schema_migrasi', 'DELETE') AS ada`);
    expect(hak[0].ada).toBe(false);
  });

  it("migrasi 018: tidak ada fungsi aplikasi (non-ekstensi) yang bisa dieksekusi PUBLIC; ktu_app tetap bisa", async () => {
    const r = await pemilik(`SELECT p.oid::regprocedure::text AS f,
        (p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)) AS publik,
        has_function_privilege('ktu_app', p.oid, 'EXECUTE') AS app
      FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`);
    expect(r.length).toBeGreaterThan(30);
    expect(r.filter((x) => x.publik).map((x) => x.f)).toEqual([]);
    expect(r.filter((x) => !x.app).map((x) => x.f)).toEqual([]);
  });

  it("fungsi SECURITY DEFINER: tidak bisa dieksekusi PUBLIC, search_path terkunci (public, pg_temp)", async () => {
    const r = await pemilik(`SELECT proname, proacl::text AS acl, proconfig::text AS cfg FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosecdef`);
    expect(r.length).toBeGreaterThan(20);
    for (const f of r) {
      expect(f.acl, f.proname).not.toBeNull();                  // NULL = hak bawaan (PUBLIC boleh eksekusi)
      expect(f.acl, f.proname).not.toMatch(/(^|[{,])=X/);       // tidak ada hak PUBLIC
      expect(f.cfg, f.proname).toContain("search_path=public, pg_temp");
    }
  });

  it("tanpa identitas pengguna: tidak satu baris pun terbaca dari tabel yang baru dilindungi", async () => {
    for (const t of TABEL_BARU.filter((x) => x !== "pengguna")) expect(await n(null, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    expect(await n(null, "SELECT count(*) AS n FROM pengguna_nama")).toBe(0);
    expect(await n(null, "SELECT count(id) AS n FROM pengguna")).toBe(0);
  });
});

describe("A. akun, sesi, percobaan login", () => {
  it("hash password & secret MFA tidak bisa dibaca lewat kueri biasa, bahkan oleh Admin", async () => {
    for (const kol of ["password_hash", "mfa_secret_enc", "mfa_langkah_terakhir"]) {
      await expect(q(admin, `SELECT ${kol} FROM pengguna LIMIT 1`)).rejects.toThrow(/permission denied/);
      await expect(q(gudang, `SELECT ${kol} FROM pengguna WHERE id = $1`, [gudang.id])).rejects.toThrow(/permission denied/);
    }
    await expect(q(admin, "SELECT * FROM pengguna LIMIT 1")).rejects.toThrow(/permission denied/);
  });

  it("Karyawan hanya melihat baris akunnya sendiri; nama rekan tersedia lewat pengguna_nama tanpa peran/status keamanan", async () => {
    expect((await q(gudang, "SELECT id FROM pengguna")).rows.map((r) => r.id)).toEqual([gudang.id]);
    expect(await n(gudang, "SELECT count(*) AS n FROM pengguna_nama")).toBeGreaterThan(5);
    const kol = (await q(gudang, "SELECT * FROM pengguna_nama LIMIT 1")).fields.map((f) => f.name).sort();
    expect(kol).toEqual(["aktif", "id", "karyawan_id", "login_id", "nama_tampil"]);
    expect(await n(mgr, "SELECT count(id) AS n FROM pengguna")).toBeGreaterThan(5);   // Manajemen: jejak audit
    expect(await n(admin, "SELECT count(id) AS n FROM pengguna")).toBeGreaterThan(5);
  });

  it("tidak bisa menaikkan hak sendiri: ubah peran/aktif/kunci akun sendiri lewat SQL tidak berpengaruh", async () => {
    for (const set of ["peran_dasar = 'ADMIN'", "aktif = true", "gagal_login = 0, terkunci_sampai = NULL", "wajib_ganti_password = false"]) {
      expect((await q(gudang, `UPDATE pengguna SET ${set} WHERE id = $1`, [gudang.id])).rowCount, set).toBe(0);
    }
    expect((await q(mgr, "UPDATE pengguna SET peran_dasar = 'ADMIN' WHERE id = $1", [mgr.id])).rowCount).toBe(0);
    expect((await pemilik("SELECT peran_dasar FROM pengguna WHERE id = $1", [gudang.id]))[0].peran_dasar).toBe("KARYAWAN");
    await expect(q(gudang, "INSERT INTO pengguna (login_id, nama_tampil, peran_dasar, password_hash, dibuat_oleh) VALUES ('uji.naik', 'X', 'ADMIN', 'x', $1)", [gudang.id])).rejects.toThrow(DITOLAK);
  });

  it("peran & penugasan: hanya Admin yang menulis, tak seorang pun (termasuk Admin) menugaskan dirinya sendiri", async () => {
    await expect(q(gudang, "INSERT INTO pengguna_peran (pengguna_id, peran_kode, dibuat_oleh) VALUES ($1, 'PURCHASING', $1)", [gudang.id])).rejects.toThrow(DITOLAK);
    await expect(q(mgr, "INSERT INTO penugasan_persetujuan (pengguna_id, jenis_dokumen, dibuat_oleh) VALUES ($1, 'PO', $1)", [mgr.id])).rejects.toThrow(DITOLAK);
    await expect(q(admin, "INSERT INTO penugasan_persetujuan (pengguna_id, jenis_dokumen, dibuat_oleh) VALUES ($1, 'PO', $1)", [admin.id])).rejects.toThrow(DITOLAK);
    await expect(q(beli, "INSERT INTO penugasan_persetujuan (pengguna_id, jenis_dokumen, dibuat_oleh) VALUES ($1, 'PO', $2)", [gudang.id, beli.id])).rejects.toThrow(DITOLAK);
    expect((await q(gudang, "DELETE FROM pengguna_peran WHERE pengguna_id = $1", [gudang.id])).rowCount).toBe(0);
    expect((await q(mgr, "DELETE FROM penugasan_persetujuan WHERE pengguna_id = $1", [mgr.id])).rowCount).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM pengguna_peran WHERE pengguna_id <> $1", [gudang.id])).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM penugasan_persetujuan WHERE pengguna_id <> $1", [gudang.id])).toBe(0);
    await expect(q(admin, "UPDATE peran_fungsional SET izin = array_append(izin, 'akun.kelola') WHERE kode = 'PIC_SITE'")).resolves.toMatchObject({ rowCount: 0 });
  });

  it("sesi: hanya milik sendiri; tidak bisa membuat sesi orang lain atau sesi 'lolos MFA' tanpa verifikasi kode", async () => {
    const kunci = `uji-rls-${Date.now()}`;
    await pemilik("INSERT INTO sesi (id, pengguna_id, kedaluwarsa) VALUES ($1, $2, now() + interval '1 hour')", [kunci, mgr.id]);
    expect(await n(gudang, "SELECT count(*) AS n FROM sesi WHERE pengguna_id <> $1", [gudang.id])).toBe(0);
    expect((await q(gudang, "DELETE FROM sesi WHERE id = $1", [kunci])).rowCount).toBe(0);
    await expect(q(gudang, "INSERT INTO sesi (id, pengguna_id, kedaluwarsa) VALUES ($1, $2, now() + interval '1 hour')", [`${kunci}-x`, mgr.id])).rejects.toThrow(DITOLAK);
    await expect(q(mgr, "INSERT INTO sesi (id, pengguna_id, kedaluwarsa, mfa_lolos) VALUES ($1, $2, now() + interval '1 hour', true)", [`${kunci}-y`, mgr.id])).rejects.toThrow(DITOLAK);
    await expect(q(mgr, "UPDATE sesi SET mfa_lolos = true WHERE id = $1", [kunci])).rejects.toThrow(/permission denied/);
    await q(gudang, "INSERT INTO sesi (id, pengguna_id, kedaluwarsa) VALUES ($1, $2, now() + interval '1 hour')", [`${kunci}-z`, gudang.id]);  // sesi biasa milik sendiri: boleh
    expect((await pemilik("SELECT mfa_lolos FROM sesi WHERE id = $1", [kunci]))[0].mfa_lolos).toBe(false);
  });

  it("percobaan login: hanya Admin yang membaca; tidak bisa ditulis/dihapus langsung", async () => {
    await q(null, "SELECT auth_catat_percobaan('uji.rls.tidak.ada', '10.9.9.9', false)");
    for (const u of [mgr, gudang, hr]) expect(await n(u, "SELECT count(*) AS n FROM percobaan_login"), u.loginId).toBe(0);
    expect(await n(admin, "SELECT count(*) AS n FROM percobaan_login")).toBeGreaterThan(0);
    await expect(q(null, "INSERT INTO percobaan_login (login_id, ip, berhasil) VALUES ('x', '1.1.1.1', true)")).rejects.toThrow(/permission denied/);
    await expect(q(admin, "DELETE FROM percobaan_login")).rejects.toThrow(/permission denied/);
  });

  it("fungsi masuk sempit: satu ID persis, tanpa pola/daftar, tanpa secret MFA; tidak membuka kunci tanpa identitas", async () => {
    const r = await q(null, "SELECT * FROM auth_kredensial('admin.demo')");
    expect(r.rowCount).toBe(1);
    expect(r.fields.map((f) => f.name)).not.toContain("mfa_secret_enc");
    for (const pola of ["admin%", "%", "ADMIN.DEMO", ""]) expect((await q(null, "SELECT * FROM auth_kredensial($1)", [pola])).rowCount, pola).toBe(0);
    await pemilik("UPDATE pengguna SET gagal_login = 3 WHERE id = $1", [akunUji]);
    await q(null, "SELECT auth_akun_berhasil()");                              // tanpa identitas: tidak berbuat apa-apa
    await q(gudang, "SELECT auth_akun_berhasil()");                            // identitas lain: hanya menyentuh akunnya sendiri
    expect((await pemilik("SELECT gagal_login FROM pengguna WHERE id = $1", [akunUji]))[0].gagal_login).toBe(3);
    await q(null, "SELECT auth_akun_gagal($1, 5, 15)", [akunUji]);           // hanya bisa menambah, tidak mengurangi
    expect((await pemilik("SELECT gagal_login FROM pengguna WHERE id = $1", [akunUji]))[0].gagal_login).toBe(4);
    await pemilik("UPDATE pengguna SET gagal_login = 0 WHERE id = $1", [akunUji]);
  });

  it("fungsi milik sendiri hanya berlaku untuk identitas saat ini; MFA aktif tidak bisa ditimpa; kode lama/ulang ditolak", async () => {
    expect((await q(null, "SELECT auth_hash_saya() AS h")).rows[0].h).toBeNull();
    expect((await q(null, "SELECT * FROM auth_mfa_saya()")).rowCount).toBe(0);
    expect((await q(null, "SELECT auth_ganti_password($1) AS ok", [await hashPassword("tanpa-identitas-123")])).rows[0].ok).toBe(false);
    await expect(q(gudang, "SELECT auth_ganti_password('bukan-hash')")).rejects.toThrow(/hash/);
    const sebelum = (await pemilik("SELECT password_hash FROM pengguna WHERE id = $1", [mgr.id]))[0].password_hash;
    expect((await pemilik("SELECT password_hash FROM pengguna WHERE id = $1", [mgr.id]))[0].password_hash).toBe(sebelum);
    // Admin demo memakai MFA aktif: secret tidak bisa diganti, langkah lama/terlalu jauh ditolak.
    expect((await q(admin, "SELECT auth_mfa_secret_baru('palsu') AS ok")).rows[0].ok).toBe(false);
    const kini = Math.floor(Date.now() / 30000);
    for (const l of [kini - 10, kini + 10, 0]) expect((await q(admin, "SELECT auth_mfa_konfirmasi($1) AS ok", [l])).rows[0].ok, String(l)).toBe(false);
    expect((await q(gudang, "SELECT * FROM auth_sesi('tidak-ada', 4)")).rowCount).toBe(0);
  });
});

describe("B. jejak persetujuan", () => {
  it("hanya bisa dicatat atas nama sendiri; non-pimpinan hanya melihat catatannya sendiri; tidak bisa diubah", async () => {
    await expect(q(gudang, "INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh) VALUES ('PO', gen_random_uuid(), 'SETUJUI', $1)", [mgr.id])).rejects.toThrow(DITOLAK);
    await expect(q(null, "INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh) VALUES ('PO', gen_random_uuid(), 'SETUJUI', $1)", [mgr.id])).rejects.toThrow(DITOLAK);
    expect(await n(gudang, "SELECT count(*) AS n FROM persetujuan WHERE oleh <> $1", [gudang.id])).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM persetujuan WHERE oleh = $1", [gudang.id])).toBeGreaterThan(0);  // pengajuan koreksi di beforeAll
    expect(await n(mgr, "SELECT count(*) AS n FROM persetujuan WHERE oleh <> $1", [mgr.id])).toBeGreaterThan(0);
    await expect(q(admin, "UPDATE persetujuan SET aksi = 'TOLAK'")).rejects.toThrow(/permission denied/);
    await expect(q(admin, "DELETE FROM persetujuan")).rejects.toThrow(/permission denied/);
  });
});

describe("C. data induk", () => {
  it("dibaca semua pengguna teridentifikasi; ditulis hanya pengelola data induk (bukan PIC, Gudang, Manajemen)", async () => {
    for (const u of [site, gudang, hr, mgr]) {
      expect(await n(u, "SELECT count(*) AS n FROM barang"), u.loginId).toBeGreaterThan(0);
      await expect(q(u, "INSERT INTO satuan (kode, nama) VALUES ('ZZ', 'Palsu')")).rejects.toThrow(DITOLAK);
      await expect(q(u, "INSERT INTO site (kode, nama) VALUES ('ZZ-PALSU', 'Palsu')")).rejects.toThrow(DITOLAK);
      for (const t of ["barang", "site", "gudang", "satuan", "kategori"]) {
        expect((await q(u, `UPDATE ${t} SET aktif = false WHERE true`)).rowCount, `${u.loginId} ${t}`).toBe(0);
      }
    }
    await expect(q(admin, "UPDATE barang_kode_lama SET kode_lama = 'x'")).rejects.toThrow(/permission denied/);
    expect(await n(admin, "SELECT count(*) AS n FROM barang WHERE NOT aktif AND id = $1", [barang])).toBe(0);
  });
});

describe("D. insentif", () => {
  it("periode: tidak terlihat oleh peran tanpa kaitan insentif; hanya Admin/konfigurasi yang membuat; penutupan hanya oleh penyetuju", async () => {
    for (const u of [gudang, site, beli, hr]) expect(await n(u, "SELECT count(*) AS n FROM insentif_periode"), u.loginId).toBe(0);
    await expect(q(tk, "INSERT INTO insentif_periode (kode, mulai, selesai, dibuat_oleh) VALUES ('UJI-RLS-X', '2001-01-01', '2001-01-02', $1)", [tk.id])).rejects.toThrow(DITOLAK);
    await expect(q(mgr, "INSERT INTO insentif_periode (kode, mulai, selesai, dibuat_oleh) VALUES ('UJI-RLS-Y', '2001-02-01', '2001-02-02', $1)", [mgr.id])).rejects.toThrow(DITOLAK);
    const p = await pemilik("INSERT INTO insentif_periode (kode, mulai, selesai, dibuat_oleh) VALUES ($1, '2001-03-01', '2001-03-02', $2) RETURNING id", [`UJI-RLS-${Date.now() % 1e6}`, admin.id]);
    // Trigger penutupan menolak lebih dulu; perubahan kolom lain yang diizinkan trigger tetap ditolak RLS.
    await expect(q(tk, "UPDATE insentif_periode SET status = 'DITUTUP' WHERE id = $1", [p[0].id])).rejects.toThrow(/row-level security|lewat pengajuan/);
    const tanpaUbah = await q(tk, "UPDATE insentif_periode SET status = status WHERE id = $1", [p[0].id]).then(() => "lolos", (e: Error) => e.message);
    expect(tanpaUbah).toMatch(/row-level security|ditutup/);
    expect((await pemilik("SELECT status FROM insentif_periode WHERE id = $1", [p[0].id]))[0].status).toBe("PERSIAPAN");
  });

  it("versi aturan: isi tidak bisa diubah; pembuat tidak bisa memutus miliknya sendiri lewat SQL; yang tidak ditugaskan juga tidak", async () => {
    await expect(q(admin, "UPDATE aturan_versi SET nilai = '{\"x\":2}' WHERE id = $1", [aturanAdmin])).rejects.toThrow(/permission denied/);
    await expect(q(admin, "UPDATE aturan_versi SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [aturanAdmin, admin.id])).rejects.toThrow(DITOLAK);
    await expect(q(tk, "UPDATE aturan_versi SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [aturanAdmin, tk.id])).rejects.toThrow(DITOLAK);
    expect((await pemilik("SELECT status FROM aturan_versi WHERE id = $1", [aturanAdmin]))[0].status).toBe("DIAJUKAN");
    for (const u of [gudang, site, beli]) expect(await n(u, "SELECT count(*) AS n FROM aturan_versi"), u.loginId).toBe(0);
  });
});

describe("E. baris stok & surat jalan, penomoran", () => {
  it("baris koreksi stok mengikuti gudang induknya; tidak bisa ditambah ke koreksi orang lain atau diubah", async () => {
    expect(await n(site, "SELECT count(*) AS n FROM koreksi_stok_baris WHERE koreksi_id = $1", [koreksiPusat])).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM koreksi_stok_baris WHERE koreksi_id = $1", [koreksiPusat])).toBe(1);
    await expect(q(admin, "INSERT INTO koreksi_stok_baris (koreksi_id, barang_id, qty) VALUES ($1, $2, 99)", [koreksiPusat, barang])).rejects.toThrow(DITOLAK);
    await expect(q(gudang, "UPDATE koreksi_stok_baris SET qty = 999 WHERE koreksi_id = $1", [koreksiPusat])).rejects.toThrow(/permission denied/);
  });

  it("baris surat jalan: hanya jumlah diterima yang bisa diubah, hanya oleh penerima di site tujuan setelah dikirim", async () => {
    expect(await n(hr, "SELECT count(*) AS n FROM surat_jalan_baris")).toBe(0);
    await expect(q(gudang, "UPDATE surat_jalan_baris SET qty_kirim = 999 WHERE surat_jalan_id = $1", [sjId])).rejects.toThrow(/permission denied/);
    await expect(q(site, "UPDATE surat_jalan_baris SET qty_terima = 1 WHERE surat_jalan_id = $1", [sjId])).rejects.toThrow(DITOLAK);   // belum dikirim
    await jalan(gudang, (k) => kirimSJ(k, sjId));
    await expect(q(gudang, "UPDATE surat_jalan_baris SET qty_terima = 0 WHERE surat_jalan_id = $1", [sjId])).rejects.toThrow(DITOLAK);  // bukan penerima
    await expect(q(gudang, "INSERT INTO surat_jalan_baris (surat_jalan_id, barang_id, qty_kirim) VALUES ($1, $2, 5)", [sjId, barang])).rejects.toThrow(DITOLAK);  // sudah dikirim
    expect((await q(site, "UPDATE surat_jalan_baris SET qty_terima = qty_kirim WHERE surat_jalan_id = $1", [sjId])).rowCount).toBe(1);
  });

  it("nomor dokumen: tanpa identitas tidak bisa dibaca atau dinaikkan; tidak bisa dihapus", async () => {
    await expect(q(null, "INSERT INTO nomor_urut (jenis, tahun, terakhir) VALUES ('UJI', 2001, 1)")).rejects.toThrow(DITOLAK);
    await expect(q(admin, "DELETE FROM nomor_urut")).rejects.toThrow(/permission denied/);
    expect(await n(gudang, "SELECT count(*) AS n FROM nomor_urut")).toBeGreaterThan(0);
  });

  it("G. ledger & dokumen stok: lokasi saja tidak cukup, izin harus ada pada penugasan yang sama", async () => {
    // HR berpenugasan global tetapi tanpa izin stok/SJ: sebelumnya bisa membaca & menulis lewat SQL.
    for (const t of ["stok_mutasi", "stok_saldo", "koreksi_stok", "penerimaan", "surat_jalan"]) expect(await n(hr, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    await expect(q(hr, `INSERT INTO stok_mutasi (nomor, jenis, sumber, gudang_id, barang_id, qty, tanggal, dibuat_oleh)
      VALUES ('X-RLS-HR', 'MASUK', 'MANUAL', $1, $2, 5, current_date, $3)`, [gPusat, barang, hr.id])).rejects.toThrow(DITOLAK);
    await expect(q(hr, "INSERT INTO koreksi_stok (nomor, tipe, gudang_id, tanggal, alasan, dibuat_oleh) VALUES ('X-RLS-K', 'PENYESUAIAN', $1, current_date, 'x', $2)", [gPusat, hr.id])).rejects.toThrow(DITOLAK);
    // Gudang tidak bisa menulis mutasi di luar sumber/arah izinnya (mis. "koreksi" tanpa persetujuan, atau masuk lewat sumber surat jalan).
    for (const [sumber, jenis, qty] of [["KOREKSI", "PENYESUAIAN", 5], ["SURAT_JALAN", "MASUK", 5], ["RETUR", "KELUAR", -1], ["MANUAL", "MASUK", -3]] as const) {
      await expect(q(gudang, `INSERT INTO stok_mutasi (nomor, jenis, sumber, gudang_id, barang_id, qty, tanggal, dibuat_oleh)
        VALUES ($4, $5, $6, $1, $2, $7, current_date, $3)`, [gPusat, barang, gudang.id, `X-RLS-${sumber}`, jenis, sumber, qty])).rejects.toThrow(DITOLAK);
    }
    // PIC Utara tidak melihat ledger Gudang Pusat; Gudang Pusat tidak melihat ledger gudang lain.
    expect(await n(site, "SELECT count(*) AS n FROM stok_mutasi WHERE gudang_id = $1", [gPusat])).toBe(0);
    expect(await n(gudang, "SELECT count(*) AS n FROM stok_mutasi WHERE gudang_id <> $1", [gPusat])).toBe(0);
    // Maker-checker koreksi stok di database: pembuat tidak bisa memutus; yang tidak ditugaskan juga tidak.
    for (const u of [gudang, site, beli]) {
      const r = await q(u, "UPDATE koreksi_stok SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [koreksiPusat, u.id]).then((x) => x.rowCount, (e: Error) => e.message);
      expect(r === 0 || DITOLAK.test(String(r)), `${u.loginId}: ${r}`).toBe(true);
    }
    expect((await pemilik("SELECT status FROM koreksi_stok WHERE id = $1", [koreksiPusat]))[0].status).toBe("DIAJUKAN");
    // Surat jalan: HR & Purchasing tidak bisa mengubah status; PIC tidak bisa membuat SJ.
    for (const u of [hr, beli]) expect((await q(u, "UPDATE surat_jalan SET status = 'DIBATALKAN' WHERE id = $1", [sjId])).rowCount, u.loginId).toBe(0);
    await expect(q(site, "INSERT INTO surat_jalan (nomor, tanggal, gudang_asal_id, site_tujuan_id, dibuat_oleh) VALUES ('X-RLS-SJ', current_date, $1, $2, $3)", [gPusat, sUtara, site.id])).rejects.toThrow(DITOLAK);
  });

  it("H. izin dari penugasan di satu site tidak bisa dipinjam untuk site lain", async () => {
    // Akun uji: PIC Site di Utara (pr.lihat) + Timekeeper di Selatan (tanpa pr.lihat). Sebelum 017, kombinasi
    // app_izin('pr.lihat') AND app_site_ok(Selatan) membuka PR Selatan.
    const sSelatan = (await pemilik("SELECT id FROM site WHERE kode = 'SELATAN'"))[0].id;
    const prSelatan = await jalan(admin, (k) => buatPR(k, { siteId: sSelatan, tanggal: hari, keperluan: "Uji presisi RLS (contoh)", baris: [{ deskripsi: "Barang contoh", satuan: "PCS", qty: 1 }] }));
    await jalan(admin, (k) => tambahPeran(k, akunUji, "PIC_SITE", { siteId: sUtara }));
    await jalan(admin, (k) => tambahPeran(k, akunUji, "TIMEKEEPER", { siteId: sSelatan }));
    const u = await sebagai((await pemilik("SELECT login_id FROM pengguna WHERE id = $1", [akunUji]))[0].login_id);
    try {
      expect(await n(u, "SELECT count(*) AS n FROM pr WHERE id = $1", [prSelatan])).toBe(0);
      await expect(q(u, "INSERT INTO pr (nomor, site_id, tanggal, dibuat_oleh) VALUES ('X-RLS-PINJAM', $1, current_date, $2)", [sSelatan, u.id])).rejects.toThrow(DITOLAK);
      // ritase.buat hanya di Selatan; tidak bisa dipakai untuk mencatat di Utara (tempat ia PIC Site).
      await expect(q(u, "INSERT INTO ritase (tanggal, site_id, unit, jumlah_rit, dibuat_oleh) VALUES ('2001-01-05', $1, 'UNIT-UJI', 1, $2)", [sUtara, u.id])).rejects.toThrow(/row-level security/);
      expect(await n(u, "SELECT count(*) AS n FROM ritase WHERE site_id = $1", [sUtara])).toBe(0);   // insentif.lihat hanya di Selatan
    } finally {
      for (const r of await pemilik("SELECT id FROM pengguna_peran WHERE pengguna_id = $1", [akunUji])) await jalan(admin, (k) => hapusPeran(k, r.id));
    }
  });

  it("I. maker-checker di database: status dokumen hanya diubah penyetuju yang ditugaskan, bukan pembuat; isi tidak bisa diubah", async () => {
    const prSendiri = await jalan(site, (k) => buatPR(k, { siteId: sUtara, tanggal: hari, keperluan: "Uji maker-checker SQL (contoh)", baris: [{ deskripsi: "Barang contoh", satuan: "PCS", qty: 1 }] }));
    const setuju = (u: U) => q(u, "UPDATE pr SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [prSendiri, u.id])
      .then((r) => `baris:${r.rowCount}`, (e: Error) => e.message);
    expect(await setuju(site)).toMatch(/row-level security/);          // pembuat
    expect(await setuju(beli)).toMatch(/row-level security|baris:0/);  // melihat PR, tidak ditugaskan
    expect(await setuju(tk)).toMatch(/row-level security|baris:0/);
    await expect(q(beli, "UPDATE pr SET keperluan = 'diubah' WHERE id = $1", [prSendiri])).rejects.toThrow(/permission denied/);
    expect((await pemilik("SELECT status FROM pr WHERE id = $1", [prSendiri]))[0].status).toBe("DIAJUKAN");
    // Penyetuju yang ditugaskan (Manajemen demo) tidak bisa mencatat keputusan atas nama orang lain.
    await expect(q(mgr, "UPDATE pr SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE id = $1", [prSendiri, admin.id])).rejects.toThrow(/row-level security/);
    for (const t of ["po_revisi", "retur", "faktur", "nota", "koreksi_ritase", "penutupan_periode", "koreksi_stok"]) {
      await expect(q(admin, `UPDATE ${t} SET dibuat_oleh = dibuat_oleh WHERE false`), t).rejects.toThrow(/permission denied/);
    }
    await expect(q(admin, "UPDATE po SET vendor_id = vendor_id WHERE false")).rejects.toThrow(/permission denied/);
  });

  it("pool ktu_app tanpa transaksi pun tidak melihat apa-apa", async () => {
    expect(Number((await pool.query("SELECT count(*) AS n FROM barang")).rows[0].n)).toBe(0);
  });
});
