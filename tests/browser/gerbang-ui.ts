// Gerbang staging (HTTP Basic, gagal-tertutup). Jalankan terhadap server dengan KTU_LINGKUNGAN=staging:
//   KTU_UJI_ENV_FILE=<env staging> KTU_UJI_URL=http://127.0.0.1:3200 NODE_PATH=node_modules npx tsx tests/browser/gerbang-ui.ts
// Bila server bukan staging (gerbang tidak aktif) → TIDAK DIUJI (exit 2). Hanya membaca; tidak mengubah data selain sesi login.
import { chromium } from "@playwright/test";
import { ENV, UJI_URL, masuk } from "../e2e/bantu";

const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n}${info ? ` — ${info}` : ""}`);
const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`;

(async () => {
  const user = ENV.STAGING_GERBANG_USER, pw = ENV.STAGING_GERBANG_PASSWORD;
  const polos = await fetch(`${UJI_URL}/masuk`, { redirect: "manual" });
  if (polos.status !== 401 && polos.status !== 503) {
    console.log(`TIDAK DIUJI gerbang staging tidak aktif di ${UJI_URL} (status ${polos.status})`);
    process.exit(2);
  }
  if (!user || !pw) { console.log("TIDAK DIUJI kredensial gerbang tidak ada di KTU_UJI_ENV_FILE"); process.exit(2); }

  cek("Tanpa kredensial → 401 + WWW-Authenticate", polos.status === 401 && /Basic/.test(polos.headers.get("www-authenticate") ?? ""), `${polos.status}`);
  for (const [nama, rute, h] of [
    ["header prefetch palsu", "/", { "next-router-prefetch": "1", purpose: "prefetch" }],
    ["permintaan RSC", "/persetujuan", { RSC: "1" }],
    ["API ekspor", "/api/ekspor/stok", {}],
    ["kredensial salah", "/", { Authorization: basic(user, `${pw}x`) }],
    ["user salah", "/", { Authorization: basic(`${user}x`, pw) }],
  ] as const) {
    const r = await fetch(`${UJI_URL}${rute}`, { headers: h as Record<string, string>, redirect: "manual" });
    cek(`Ditolak: ${nama}`, r.status === 401, `${r.status}`);
  }
  const benar = await fetch(`${UJI_URL}/masuk`, { headers: { Authorization: basic(user, pw) }, redirect: "manual" });
  cek("Kredensial benar → halaman login tampil", benar.status === 200, `${benar.status}`);
  cek("Header X-Robots-Tag noindex", /noindex/.test(benar.headers.get("x-robots-tag") ?? ""));
  cek("CSP tetap terpasang", /default-src 'self'/.test(benar.headers.get("content-security-policy") ?? ""));

  // Alur nyata di belakang gerbang: login + MFA (server action), navigasi, logout.
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ baseURL: UJI_URL, httpCredentials: { username: user, password: pw } });
    const p = await ctx.newPage();
    await masuk(p, "admin.demo");
    cek("Login + MFA admin di belakang gerbang", new URL(p.url()).pathname === "/");
    await p.goto("/persetujuan");
    cek("Navigasi halaman terlindungi", (await p.locator("main h1").first().innerText()).length > 0);
    const kosong = await (await b.newContext({ baseURL: UJI_URL })).newPage();
    const r = await kosong.goto("/");
    cek("Browser tanpa kredensial gerbang tidak bisa membuka aplikasi", r?.status() === 401, `${r?.status()}`);
  } finally {
    await b.close();
  }
  console.log(hasil.join("\n"));
  process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 400)); console.log(hasil.join("\n")); process.exit(1); });
