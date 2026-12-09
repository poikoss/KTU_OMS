// Uji browser Dashboard Laporan: grafik hanya di /laporan, saringan bekerja, izin per peran, tanpa galat konsol,
// tampilan desktop & tablet. Jalankan terhadap build produksi lokal (lihat tests/browser/README.md).
import { chromium, type Page } from "@playwright/test";
import { masuk, UJI_URL } from "../e2e/bantu";

const hasil: string[] = [];
let gagal = 0;
const cek = (nama: string, ok: boolean, info = "") => { hasil.push(`${ok ? "LULUS" : "GAGAL"} ${nama} ${info}`); if (!ok) gagal++; };
const LAYAR = process.env.KTU_UJI_LAYAR; // folder tangkapan layar (opsional)

/** Galat konsol & halaman, serta respons 5xx selama fn berjalan. */
async function pantau(p: Page, fn: () => Promise<void>) {
  const galat: string[] = [];
  const kons = (m: { type(): string; text(): string }) => { if (m.type() === "error") galat.push(m.text()); };
  const hal = (e: Error) => galat.push(e.message);
  const resp = (r: { status(): number; url(): string }) => { if (r.status() >= 500) galat.push(`${r.status()} ${r.url()}`); };
  p.on("console", kons); p.on("pageerror", hal); p.on("response", resp);
  await fn();
  p.off("console", kons); p.off("pageerror", hal); p.off("response", resp);
  return galat;
}
const teksKPI = async (p: Page, label: string) => (await p.locator("p", { hasText: new RegExp(`^${label}$`) }).first().locator("xpath=following-sibling::p[1]").innerText()).trim();

(async () => {
  const b = await chromium.launch();
  try { await jalankan(b); } catch (e) { cek("Uji berjalan tanpa pengecualian", false, String(e).split("\n")[0].slice(0, 200)); }
  await b.close();
  console.log(hasil.join("\n"));
  console.log(`\nRingkasan: ${hasil.length - gagal} LULUS, ${gagal} GAGAL`);
  process.exit(gagal ? 1 : 0);
})();

async function jalankan(b: import("@playwright/test").Browser) {
  const buka = async (login: string, lebar = 1440) => { const p = await (await b.newContext({ baseURL: UJI_URL, viewport: { width: lebar, height: 1000 } })).newPage(); await masuk(p, login); return p; };

  // ---- Admin, desktop
  const a = await buka("admin.demo");
  const galatLaporan = await pantau(a, async () => { await a.goto("/laporan"); await a.waitForLoadState("networkidle"); });
  cek("Admin: /laporan tanpa galat konsol/5xx", galatLaporan.length === 0, galatLaporan.slice(0, 3).join(" | "));
  cek("Judul Dashboard Laporan", await a.getByRole("heading", { name: "Dashboard Laporan", level: 1 }).isVisible());
  for (const j of ["Ringkasan operasional", "Pengadaan & pembelian", "Persediaan & gudang", "Distribusi & logistik", "Sumber daya manusia", "Perbandingan periode", "Laporan rinci"])
    cek(`Bagian "${j}" tampil`, await a.getByRole("heading", { name: j, level: 2 }).isVisible());
  const svg = await a.locator("main svg[role=img]").count();
  cek("Grafik garis/kolom tampil (SVG ber-role img)", svg >= 4, `jumlah=${svg}`);
  cek("Setiap grafik punya tabel data", (await a.getByText("Lihat tabel data").count()) >= svg);
  cek("Kehadiran: empty state menjelaskan alasan", await a.getByText("Data kehadiran belum tersedia").isVisible());
  cek("Tidak ada nilai insentif rupiah", !(await a.locator("#sdm").innerText()).match(/insentif[^.\n]*Rp/i));
  // Tooltip saat hover pada grafik pertama
  const g1 = a.locator("main svg[role=img]").first();
  const kotak = (await g1.boundingBox())!;
  await a.mouse.move(kotak.x + kotak.width * 0.6, kotak.y + kotak.height / 2);
  cek("Tooltip muncul saat hover", await a.locator("main [role=status]").first().isVisible());
  if (LAYAR) await a.screenshot({ path: `${LAYAR}/laporan-desktop.png`, fullPage: true });

  // ---- Saringan bekerja & bisa diatur ulang
  const sebelum = await teksKPI(a, "Pergerakan stok masuk");
  await a.selectOption("select[name=site]", { label: "Site Contoh Utara" });
  await a.getByRole("button", { name: /Terapkan/ }).click();
  await a.waitForURL(/site=/); await a.waitForLoadState("networkidle");
  cek("Saringan site tampil sebagai chip aktif", await a.getByText(/^Site: Site Contoh Utara/).isVisible());
  const sesudah = await teksKPI(a, "Pergerakan stok masuk");
  cek("Saringan site mengubah angka", sebelum !== sesudah, `${sebelum} → ${sesudah}`);
  await a.getByRole("link", { name: "Atur ulang saringan" }).click();
  await a.waitForURL((u) => u.pathname === "/laporan" && !u.search); await a.waitForLoadState("networkidle");
  cek("Atur ulang mengembalikan angka bawaan", (await teksKPI(a, "Pergerakan stok masuk")) === sebelum);
  const awalBulan = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }).slice(0, 8) + "01";
  await a.getByRole("link", { name: "Bulan ini" }).click();
  await a.waitForURL(new RegExp(`dari=${awalBulan}`)); await a.waitForLoadState("networkidle");
  cek("Rentang cepat 'Bulan ini' terpilih", (await a.getByRole("link", { name: "Bulan ini" }).getAttribute("aria-current")) === "true");
  await a.goto("/laporan?dari=2026-02-30"); await a.waitForLoadState("networkidle");
  cek("Tanggal tidak sah → pesan, bukan galat", await a.getByText("Tanggal awal tidak sah").isVisible());
  await a.goto("/laporan?dari=2000-01-01&sampai=2000-01-31&banding=tidak"); await a.waitForLoadState("networkidle");
  cek("Periode tanpa data → empty state", await a.getByText("Belum ada aktivitas dalam periode ini").isVisible());

  // ---- Tidak ada grafik di halaman lain
  const RUTE = ["/", "/persetujuan", "/stok", "/stok/riwayat", "/stok/koreksi", "/surat-jalan", "/pembelian/pr", "/pembelian/po", "/pembelian/penawaran",
    "/pembelian/vendor", "/karyawan", "/insentif", "/data-induk", "/admin/akun", "/admin/audit", "/admin/pengaturan", "/laporan/posisi-stok", "/laporan/pembelian"];
  const adaGrafik: string[] = [];
  for (const r of RUTE) {
    await a.goto(r); await a.waitForLoadState("networkidle");
    const n = await a.locator("main svg[role=img], main polyline, main [style*='height:'][style*='%']").count();
    if (n) adaGrafik.push(`${r}(${n})`);
  }
  cek("Tidak ada grafik di luar /laporan", adaGrafik.length === 0, adaGrafik.join(", "));
  await a.goto("/"); await a.waitForLoadState("networkidle");
  cek("Beranda: ringkasan 6 bulan tetap ada sebagai tabel", await a.getByRole("table", { name: /Ringkasan 6 bulan/ }).count() === 1);
  cek("Beranda: tautan ke grafik di Dashboard Laporan", await a.getByRole("link", { name: "Grafik & analisis →" }).isVisible());

  // ---- Tablet
  const t = await buka("admin.demo", 820);
  await t.goto("/laporan"); await t.waitForLoadState("networkidle");
  const lebarDok = await t.evaluate(() => document.documentElement.scrollWidth);
  cek("Tablet 820px: tanpa gulir horizontal halaman", lebarDok <= 820, `scrollWidth=${lebarDok}`);
  if (LAYAR) await t.screenshot({ path: `${LAYAR}/laporan-tablet.png`, fullPage: true });

  // ---- Izin per peran
  const m = await buka("manajemen.demo");
  await m.goto("/laporan"); await m.waitForLoadState("networkidle");
  cek("Manajemen: nilai pembelian tampil (izin harga)", await m.getByText("Nilai pembelian per", { exact: false }).first().isVisible());
  for (const login of ["hr.demo", "gudang.demo"]) {
    const p = await buka(login);
    await p.goto("/laporan"); await p.waitForLoadState("networkidle");
    cek(`${login}: /laporan ditolak (tanpa laporan.lihat)`, new URL(p.url()).pathname === "/tidak-diizinkan", p.url());
  }

}
