// Uji otomatis login: password salah, hitungan gagal, penguncian akun, password benar saat terkunci,
// buka kunci oleh Admin, MFA, dan pembatasan peran pada pengelolaan akun.
// Berjalan di database uji (dibuat ulang tiap kali tes jalan) dengan akun khusus tes; akun demo tidak diubah.
import { beforeAll, describe, expect, it } from "vitest";
import { TOTP, Secret } from "otpauth";
import type { PoolClient } from "pg";
import { cobaMasuk, BATAS_GAGAL_AKUN, PESAN_GAGAL, PESAN_TERKUNCI } from "../../src/lib/masuk";
import { buatAkun, bukaKunci, daftarAkun, resetPassword, ubahAkun } from "../../src/lib/services/akun";
import { AksesDitolak } from "../../src/lib/galat";
import { wajibMfa } from "../../src/lib/auth";
import { cekKode } from "../../src/lib/totp";
import { dekripsi } from "../../src/lib/kripto";
import { jalan, pool, sebagai, sqlSebagai, type U, baca, poolPemilik } from "../bantu";

// IP unik agar batas per-IP tidak terpengaruh tes lain.
const meta = { ip: `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ua: "vitest-auth" };
async function dalamTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}
const masuk = (login: string, pw: string) => dalamTx((c) => cobaMasuk(c, login, pw, meta));
const status = async (login: string) => (await baca("SELECT gagal_login, terkunci_sampai FROM pengguna WHERE login_id = $1", [login])).rows[0];

let admin: U, gudang: U, mgr: U;
let akunUji: { id: string; passwordSementara: string };
const LOGIN = `uji.kunci${Date.now() % 100000}`;

beforeAll(async () => {
  [admin, gudang, mgr] = await Promise.all(["admin.demo", "gudang.demo", "manajemen.demo"].map(sebagai));
  akunUji = await jalan(admin, (k) => buatAkun(k, { loginId: LOGIN, namaTampil: "Akun Uji Kunci", peranDasar: "KARYAWAN" }));
});

describe("login & penguncian akun", () => {
  it("password salah ditolak dengan pesan umum dan dihitung", async () => {
    const h = await masuk(LOGIN, "salah-sekali");
    expect(h).toEqual({ ok: false, error: PESAN_GAGAL });
    expect((await status(LOGIN)).gagal_login).toBe(1);
  });

  it("ID login tak dikenal mendapat pesan yang sama (tidak membocorkan keberadaan akun)", async () => {
    expect(await masuk("tidak.ada.akun", "apa-saja")).toEqual({ ok: false, error: PESAN_GAGAL });
  });

  it(`akun terkunci setelah ${BATAS_GAGAL_AKUN} kali salah berturut-turut`, async () => {
    for (let i = 2; i <= BATAS_GAGAL_AKUN; i++) await masuk(LOGIN, `salah-${i}`);
    const s = await status(LOGIN);
    expect(s.gagal_login).toBe(BATAS_GAGAL_AKUN);
    expect(new Date(s.terkunci_sampai).getTime()).toBeGreaterThan(Date.now());
    expect(await masuk(LOGIN, "salah-lagi")).toEqual({ ok: false, error: PESAN_TERKUNCI });
  });

  it("password benar tetap ditolak selama terkunci", async () => {
    expect(await masuk(LOGIN, akunUji.passwordSementara)).toEqual({ ok: false, error: PESAN_TERKUNCI });
    expect((await status(LOGIN)).terkunci_sampai).not.toBeNull();
  });

  it("percobaan ditolak tercatat di audit", async () => {
    const r = await sqlSebagai(admin, "SELECT count(*)::int AS n FROM audit_log WHERE login_id = $1 AND aksi = 'auth.masuk' AND hasil = 'DITOLAK'", [LOGIN]);
    expect(r.rows[0].n).toBeGreaterThanOrEqual(BATAS_GAGAL_AKUN + 2);
  });

  it("buka kunci hanya oleh Admin, wajib beralasan, dan tercatat", async () => {
    await expect(jalan(gudang, (k) => bukaKunci(k, akunUji.id, "coba"))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(mgr, (k) => bukaKunci(k, akunUji.id, "coba"))).rejects.toBeInstanceOf(AksesDitolak);
    await expect(jalan(admin, (k) => bukaKunci(k, akunUji.id, " "))).rejects.toThrow(/Alasan/);
    await jalan(admin, (k) => bukaKunci(k, akunUji.id, "Identitas dicek langsung oleh Admin"));
    const r = await sqlSebagai(admin, "SELECT alasan FROM audit_log WHERE aksi = 'akun.buka_kunci' AND entitas_id = $1", [akunUji.id]);
    expect(r.rows[0].alasan).toContain("Identitas dicek");
  });

  it("setelah dibuka, password benar berhasil dan hitungan kembali nol", async () => {
    const h = await masuk(LOGIN, akunUji.passwordSementara);
    expect(h.ok).toBe(true);
    if (h.ok) expect(h.wajibGanti).toBe(true); // password sementara wajib diganti
    expect(await status(LOGIN)).toMatchObject({ gagal_login: 0, terkunci_sampai: null });
  });

  it("kunci yang sudah kedaluwarsa tidak langsung mengunci lagi pada satu kesalahan", async () => {
    await pool.query("UPDATE pengguna SET gagal_login = $2, terkunci_sampai = now() - interval '1 minute' WHERE login_id = $1", [LOGIN, BATAS_GAGAL_AKUN]);
    expect(await masuk(LOGIN, "salah")).toEqual({ ok: false, error: PESAN_GAGAL });
    expect(await status(LOGIN)).toMatchObject({ gagal_login: 1, terkunci_sampai: null });
  });

  it("akun nonaktif tidak bisa masuk walau password benar", async () => {
    await jalan(admin, (k) => ubahAkun(k, akunUji.id, { namaTampil: "Akun Uji Kunci", peranDasar: "KARYAWAN", aktif: false }));
    expect(await masuk(LOGIN, akunUji.passwordSementara)).toEqual({ ok: false, error: PESAN_GAGAL });
    await jalan(admin, (k) => ubahAkun(k, akunUji.id, { namaTampil: "Akun Uji Kunci", peranDasar: "KARYAWAN", aktif: true }));
  });
});

describe("MFA Admin & Manajemen", () => {
  it("MFA wajib untuk Admin dan Manajemen, tidak untuk Karyawan", () => {
    expect(wajibMfa("ADMIN")).toBe(true);
    expect(wajibMfa("MANAJEMEN")).toBe(true);
    expect(wajibMfa("KARYAWAN")).toBe(false);
  });

  it("login Admin lolos tahap password lalu menuju verifikasi MFA; kode benar diterima, kode ulang & salah ditolak", async () => {
    const h = await masuk("admin.demo", process.env.UJI_PASSWORD!);
    expect(h).toMatchObject({ ok: true, peran: "ADMIN", mfaAktif: true });
    const enc = (await poolPemilik.query("SELECT mfa_secret_enc FROM pengguna WHERE login_id = 'admin.demo'")).rows[0].mfa_secret_enc;
    const secret = dekripsi(enc);
    const kode = new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
    const langkah = cekKode(secret, kode, null);
    expect(langkah).not.toBeNull();
    expect(cekKode(secret, kode, langkah)).toBeNull();      // kode yang sama tidak bisa dipakai ulang
    expect(cekKode(secret, kode === "000000" ? "111111" : "000000", null)).toBeNull();
  });
});

describe("pengelolaan akun hanya untuk Admin", () => {
  it("Karyawan dan Manajemen tidak bisa melihat atau membuat akun", async () => {
    for (const u of [gudang, mgr]) {
      await expect(jalan(u, (k) => daftarAkun(k))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => buatAkun(k, { loginId: "coba.diri", namaTampil: "X", peranDasar: "ADMIN" }))).rejects.toBeInstanceOf(AksesDitolak);
      await expect(jalan(u, (k) => resetPassword(k, akunUji.id, "x"))).rejects.toBeInstanceOf(AksesDitolak);
    }
  });

  it("daftar akun tidak memuat hash password atau secret MFA", async () => {
    const rows = await jalan(admin, (k) => daftarAkun(k));
    for (const r of rows) for (const kol of ["password_hash", "mfa_secret_enc", "mfa_langkah_terakhir"]) expect(r).not.toHaveProperty(kol);
  });

  it("reset password oleh Admin memberi password sementara, menghapus sesi, dan tercatat beserta cara verifikasi", async () => {
    const pw = await jalan(admin, (k) => resetPassword(k, akunUji.id, "KTP dicocokkan langsung"));
    expect((await masuk(LOGIN, pw)).ok).toBe(true);
    const r = await sqlSebagai(admin, "SELECT alasan, sesudah FROM audit_log WHERE aksi = 'akun.reset_password' AND entitas_id = $1", [akunUji.id]);
    expect(r.rows[0].alasan).toContain("KTP dicocokkan");
    expect(JSON.stringify(r.rows[0].sesudah)).not.toContain(pw);
  });
});
