// Alur akun lewat browser setelah RLS akun/sesi (migrasi 015): buat akun, salah password, password sementara,
// ganti password wajib, keluar (cookie lama mati), aktivasi MFA Manajemen (sesi "lolos MFA" baru).
import { chromium, type Page } from "@playwright/test";
import { masuk, kodeMfa } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const BASE = "http://127.0.0.1:3000";
(async () => {
  const b = await chromium.launch();
  const baru = async (hp = false) => (await b.newContext({ baseURL: BASE, viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage();
  const admin = await baru(); await masuk(admin, "admin.demo");
  const buatAkun = async (login: string, peran: string) => {
    await admin.goto("/admin/akun/baru");
    await admin.getByLabel("ID login").fill(login);
    await admin.getByLabel("Nama tampil").fill(`Akun Uji RLS ${peran} (contoh)`);
    await admin.getByLabel("Peran dasar").selectOption(peran);
    await admin.getByRole("button", { name: /Buat akun/ }).click();
    const pw = (await admin.locator(".select-all").first().textContent({ timeout: 15000 }))!.trim();
    return pw;
  };
  const isiLogin = async (p: Page, login: string, pw: string) => {
    await p.goto("/masuk"); await p.getByLabel("ID login").fill(login); await p.getByLabel("Password").fill(pw);
    await p.getByRole("button", { name: /Masuk/ }).click();
  };
  const gantiPw = async (p: Page, lama: string, baruPw: string) => {
    await p.getByLabel("Password sementara").fill(lama); await p.getByLabel(/^Password baru/).fill(baruPw);
    await p.getByLabel("Ulangi password baru").fill(baruPw); await p.getByRole("button", { name: "Simpan password" }).click();
  };
  const unik = Date.now() % 1e6;

  // 1. Karyawan
  const lk = `uji.rlsui${unik}`; const pwK = await buatAkun(lk, "KARYAWAN");
  cek("Admin membuat akun & melihat password sementara sekali", /^[a-z]{4}-\d{4}-[a-z]{4}$/.test(pwK));
  const k = await baru(true);
  await isiLogin(k, lk, "salah-password-1");
  await k.waitForTimeout(800);
  cek("HP: password salah ditolak dengan pesan umum", /ID login atau password salah/.test(await k.locator("body").innerText()));
  await isiLogin(k, lk, pwK); await k.waitForURL(/ganti-password/, { timeout: 15000 });
  cek("Password sementara → wajib ganti password", true);
  const pwBaru = `Uji-${unik}-Baru!x`; await gantiPw(k, pwK, pwBaru);
  await k.waitForURL((u) => u.pathname === "/", { timeout: 15000 });
  cek("Ganti password berhasil → beranda", (await k.locator("main").innerText()).length > 0);
  const kuki = (await k.context().cookies()).find((c) => c.name === "ktu_sesi")!;
  await k.getByRole("button", { name: /Menu akun/ }).click();
  await k.getByRole("menuitem", { name: /Keluar/ }).click();
  await k.waitForURL(/\/masuk/, { timeout: 15000 });
  cek("Keluar → halaman masuk", true);
  const k2 = await baru(); await k2.context().addCookies([{ ...kuki }]);
  await k2.goto("/"); cek("Cookie sesi lama tidak berlaku lagi setelah keluar", /\/masuk/.test(k2.url()), k2.url());
  await isiLogin(k2, lk, pwK); await k2.waitForTimeout(800);
  cek("Password sementara lama tidak berlaku lagi", /ID login atau password salah/.test(await k2.locator("body").innerText()));
  await isiLogin(k2, lk, pwBaru); await k2.waitForURL((u) => u.pathname === "/", { timeout: 15000 });
  cek("Masuk dengan password baru", true);

  // 2. Manajemen: aktivasi MFA (secret baru, verifikasi, sesi lolos-MFA)
  const lm = `uji.rlsmgr${unik}`; const pwM = await buatAkun(lm, "MANAJEMEN");
  const m = await baru(true);
  await isiLogin(m, lm, pwM); await m.waitForURL(/ganti-password/, { timeout: 15000 });
  const pwM2 = `Mgr-${unik}-Baru!y`; await gantiPw(m, pwM, pwM2);
  await m.waitForURL(/\/mfa\/atur/, { timeout: 15000 });
  cek("Manajemen tanpa MFA diarahkan ke pemasangan MFA", true);
  await m.goto("/"); cek("Belum lolos MFA: beranda belum bisa dibuka", /\/mfa/.test(m.url()), m.url());
  await m.goto("/mfa/atur");
  await m.getByLabel("Kode 6 angka").fill("000000"); await m.getByRole("button", { name: "Aktifkan" }).click(); await m.waitForTimeout(800);
  cek("Kode MFA salah ditolak", /\/mfa\/atur/.test(m.url()) && /salah|kedaluwarsa/i.test(await m.locator("body").innerText()));
  await m.getByLabel("Kode 6 angka").fill(await kodeMfa(lm)); await m.getByRole("button", { name: "Aktifkan" }).click();
  await m.waitForURL((u) => u.pathname === "/", { timeout: 20000 });
  cek("Kode MFA benar → sesi lolos MFA → beranda Manajemen", (await m.locator("main").innerText()).length > 0);
  await m.goto("/admin/audit"); cek("Manajemen membuka Jejak Audit (peran pelaku tampil)", /Admin|Manajemen|Karyawan/.test(await m.locator("main").innerText()));

  // 3. Admin: halaman akun & beranda keamanan tetap utuh
  await admin.goto("/admin/akun"); const ta = await admin.locator("main").innerText();
  cek("Admin: daftar akun memuat akun uji", ta.includes(`Akun Uji RLS KARYAWAN (contoh)`) && ta.includes("Akun Uji RLS MANAJEMEN (contoh)"));
  await admin.goto("/"); cek("Admin: beranda tampil (indikator akun & percobaan gagal)", /akun/i.test(await admin.locator("main").innerText()));
  await b.close();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(String(e).slice(0, 600)); console.log(hasil.join("\n")); process.exit(1); });
