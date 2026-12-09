// Beranda per peran: kartu hanya muncul sesuai izin, dan angka insentif di Beranda = angka di halaman Insentif (sumber yang sama).
// Hanya GET; tidak mengubah data.
import { chromium, type Page } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const angkaDari = (t: string) => Number(t.replace(/\./g, "").match(/\d+/)?.[0] ?? NaN);
(async () => {
  const b = await chromium.launch();
  const buka = async (login: string) => { const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 1440, height: 900 } })).newPage(); await masuk(p, login); return p; };
  const kartu = (p: Page, label: string) => p.locator("main").getByText(label, { exact: true });
  // Kartu angka bertautan dirender sebagai <a>: teksnya "Label\nNilai\nCatatan"; ambil baris kedua.
  const nilaiKartu = async (p: Page, label: string) => {
    const t = (await p.locator("main a", { hasText: label }).first().innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
    return angkaDari(t[t.indexOf(label) + 1] ?? "");
  };

  const tk = await buka("timekeeper.demo");
  await tk.goto("/");
  cek("Timekeeper: kartu Rit bulan ini tampil", (await kartu(tk, "Rit bulan ini").count()) > 0);
  cek("Timekeeper: kartu Insentif driver tampil", (await tk.locator("main h2", { hasText: "Insentif driver" }).count()) > 0);
  cek("Timekeeper: tanpa data Karyawan / stok (tidak berizin)", (await kartu(tk, "Karyawan aktif").count()) === 0 && (await kartu(tk, "Posisi stok tersedia").count()) === 0);
  cek("Timekeeper: tanpa nilai rupiah di Beranda", !/Rp\s?\d/.test(await tk.locator("main").innerText()));
  const ritBeranda = await nilaiKartu(tk, "Rit bulan ini");
  await tk.goto("/insentif");
  const ritInsentif = angkaDari(await tk.locator("main").getByText("Total rit", { exact: true }).first().locator("xpath=..").innerText());
  cek("Timekeeper: Rit bulan ini (Beranda) = Total rit (Insentif, bulan ini)", ritBeranda === ritInsentif && !Number.isNaN(ritBeranda), `${ritBeranda} vs ${ritInsentif}`);

  const hr = await buka("hr.demo");
  await hr.goto("/");
  cek("HR: kartu Karyawan tanpa akun tampil", (await kartu(hr, "Karyawan tanpa akun").count()) > 0);
  cek("HR: tanpa data insentif (tidak berizin)", (await kartu(hr, "Rit bulan ini").count()) === 0 && (await hr.locator("main h2", { hasText: "Insentif driver" }).count()) === 0);

  const g = await buka("gudang.demo");
  await g.goto("/");
  cek("Gudang: tanpa data insentif & karyawan (tidak berizin)", (await kartu(g, "Rit bulan ini").count()) === 0 && (await kartu(g, "Karyawan tanpa akun").count()) === 0);

  const ad = await buka("admin.demo");
  await ad.goto("/");
  cek("Admin: kartu Akun aktif tetap tampil (tidak tergeser kartu pelengkap)", (await kartu(ad, "Akun aktif").count()) > 0);
  cek("Admin: ringkasan Insentif driver tampil", (await ad.locator("main h2", { hasText: "Insentif driver" }).count()) > 0);
  cek("Admin: aktivitas memakai label, bukan hanya kode", (await ad.getByText("Masuk ke aplikasi").count()) > 0);

  await b.close();
  console.log(hasil.join("\n"));
  process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 500)); console.log(hasil.join("\n")); process.exit(1); });
