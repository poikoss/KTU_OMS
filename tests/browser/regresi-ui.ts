import { chromium, type Browser, type BrowserContext } from "@playwright/test";
import { masuk, ENV } from "../e2e/bantu";

const BASE = "http://127.0.0.1:3000";
const RUTE = ["/", "/persetujuan", "/stok", "/stok/masuk", "/stok/keluar", "/stok/riwayat", "/stok/koreksi", "/stok/koreksi/baru",
  "/surat-jalan", "/surat-jalan/baru", "/pembelian/pr", "/pembelian/pr/baru", "/pembelian/po", "/pembelian/po/baru", "/pembelian/penawaran",
  "/pembelian/vendor", "/karyawan", "/karyawan/baru", "/data-induk", "/data-induk/barang", "/data-induk/barang/baru", "/data-induk/site",
  "/data-induk/gudang", "/data-induk/satuan", "/data-induk/kategori", "/laporan", "/laporan/posisi-stok", "/admin/akun", "/admin/akun/baru",
  "/admin/impor", "/admin/impor/baru", "/admin/pengaturan", "/admin/audit", "/insentif", "/insentif/ritase/baru"];
const PERAN = process.env.PERAN ? process.env.PERAN.split(",") : ["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo", "hr.demo", "timekeeper.demo"];
const LAYAR = { desktop: { width: 1366, height: 800 }, hp: { width: 390, height: 844 } };
// Larangan mutlak yang tidak boleh bergantung pada menu.
const LARANG: Record<string, RegExp> = {
  "manajemen.demo": /^\/admin\/(akun|impor)/,
  KARYAWAN: /^\/admin\//,
};

const temuan: string[] = [];
const ringkas: Record<string, { boleh: number; tolak: number }> = {};

async function periksaPeran(b: Browser, login: string) {
  const ctx = await b.newContext({ baseURL: BASE, viewport: LAYAR.desktop });
  const p0 = await ctx.newPage();
  await masuk(p0, login);
  const menu = await p0.locator("nav a[href^='/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
  const state = await ctx.storageState();
  await ctx.close();
  for (const [nama, vp] of Object.entries(LAYAR)) {
    const c: BrowserContext = await b.newContext({ baseURL: BASE, viewport: vp, storageState: state, isMobile: nama === "hp" });
    const p = await c.newPage();
    const galat: string[] = [];
    p.on("console", (m) => { if (m.type() === "error") galat.push(m.text().slice(0, 160)); });
    p.on("pageerror", (e) => galat.push("pageerror " + e.message.slice(0, 160)));
    const kunci = `${login} ${nama}`;
    ringkas[kunci] = { boleh: 0, tolak: 0 };
    for (const r of RUTE) {
      galat.length = 0;
      const res = await p.goto(r, { waitUntil: "networkidle" });
      const akhir = new URL(p.url()).pathname;
      const ditolak = akhir === "/tidak-diizinkan";
      if (akhir === "/masuk" || akhir.startsWith("/mfa")) temuan.push(`${kunci} ${r}: sesi hilang → ${akhir}`);
      if ((res?.status() ?? 0) >= 500) temuan.push(`${kunci} ${r}: HTTP ${res?.status()}`);
      if (ditolak) ringkas[kunci].tolak++; else ringkas[kunci].boleh++;
      if (!ditolak && nama === "desktop" && !menu.some((m) => m !== "/" && (r === m || r.startsWith(m + "/"))) && r !== "/") console.log("  di luar menu:", login, r, "→", akhir);
      // Konsistensi menu vs server: item menu yang tampil harus bisa dibuka.
      if (menu.includes(r) && ditolak) temuan.push(`${kunci} ${r}: ada di menu tetapi ditolak server`);
      const larang = LARANG[login] ?? (login.startsWith("admin") || login.startsWith("manajemen") ? null : LARANG.KARYAWAN);
      if (larang && larang.test(r) && !ditolak) temuan.push(`${kunci} ${r}: SEHARUSNYA DITOLAK, tetapi terbuka`);
      if (login === "admin.demo" && ditolak) temuan.push(`${kunci} ${r}: Admin ditolak`);
      const idGanda = await p.evaluate(() => {
        const n: Record<string, number> = {};
        document.querySelectorAll("[id]").forEach((e) => { n[e.id] = (n[e.id] ?? 0) + 1; });
        const ganda = Object.entries(n).filter(([, c]) => c > 1).map(([i]) => i);
        const yatim = [...document.querySelectorAll("label[for]")].map((l) => l.getAttribute("for")!).filter((f) => !document.getElementById(f));
        return [...ganda.map((g) => "id ganda " + g), ...yatim.map((y) => "label tanpa isian " + y)];
      });
      if (idGanda.length) temuan.push(`${kunci} ${r}: ${idGanda.join(", ")}`);
      const lebar = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (lebar > 1) temuan.push(`${kunci} ${r}: meluber horizontal ${lebar}px`);
      const g = galat.filter((x) => !/favicon|Download the React DevTools/.test(x));
      if (g.length) temuan.push(`${kunci} ${r}: console ${g.join(" | ")}`);
    }
    if (nama === "desktop") ringkas[kunci + " menu"] = { boleh: menu.length, tolak: 0 };
    await c.close();
  }
  return state;
}

async function sesi(b: Browser, adminState: Awaited<ReturnType<BrowserContext["storageState"]>>) {
  // API tanpa sesi
  const c0 = await b.newContext({ baseURL: BASE });
  for (const u of ["/api/ekspor/posisi-stok", "/api/impor/templat/satuan"]) {
    const r = await c0.request.get(u, { maxRedirects: 0 });
    if (r.status() !== 401) temuan.push(`API tanpa sesi ${u}: status ${r.status()} (harap 401)`);
  }
  // Cookie palsu
  await c0.addCookies([{ name: "ktu_sesi", value: "palsu-" + "x".repeat(40), url: BASE }]);
  const p0 = await c0.newPage();
  await p0.goto("/stok");
  if (new URL(p0.url()).pathname !== "/masuk") temuan.push(`cookie palsu tidak diarahkan ke /masuk: ${p0.url()}`);
  await c0.close();
  // Admin baru lolos password (belum MFA) tidak boleh membuka halaman/API
  const c1 = await b.newContext({ baseURL: BASE });
  const p1 = await c1.newPage();
  await p1.goto("/masuk");
  await p1.getByLabel("ID login").fill("admin.demo");
  await p1.getByLabel("Password").fill(ENV.DEMO_PASSWORD);
  await p1.getByRole("button", { name: /Masuk/ }).click();
  await p1.waitForURL(/\/mfa/);
  for (const r of ["/", "/admin/akun", "/admin/audit"]) {
    await p1.goto(r);
    if (!new URL(p1.url()).pathname.startsWith("/mfa")) temuan.push(`tanpa MFA ${r} terbuka: ${p1.url()}`);
  }
  const api = await c1.request.get("/api/ekspor/posisi-stok", { maxRedirects: 0 });
  if (api.status() !== 401) temuan.push(`API tanpa MFA: ${api.status()}`);
  await c1.close();
  // Keluar: sesi di server dihapus, cookie lama tidak bisa dipakai lagi
  const c2 = await b.newContext({ baseURL: BASE, storageState: adminState });
  const p2 = await c2.newPage();
  await p2.goto("/");
  const lama = (await c2.cookies()).find((x) => x.name === "ktu_sesi")!;
  await p2.getByRole("button", { name: /Menu akun/ }).click();
  await p2.getByRole("menuitem", { name: /Keluar/ }).click();
  await p2.waitForURL(/\/masuk/);
  await c2.close();
  const c3 = await b.newContext({ baseURL: BASE });
  await c3.addCookies([{ ...lama }]);
  const p3 = await c3.newPage();
  await p3.goto("/admin/audit");
  if (new URL(p3.url()).pathname !== "/masuk") temuan.push(`cookie setelah keluar masih berlaku: ${p3.url()}`);
  await c3.close();
}

(async () => {
  const b = await chromium.launch();
  let adminState;
  for (const l of PERAN) {
    const s = await periksaPeran(b, l);
    if (l === "admin.demo") adminState = s;
    console.log("selesai", l);
  }
  if (adminState) await sesi(b, adminState);
  await b.close();
  console.log(JSON.stringify(ringkas, null, 1));
  console.log("TEMUAN", temuan.length);
  for (const t of temuan) console.log(" -", t);
})().catch((e) => { console.error(e); process.exit(1); });
