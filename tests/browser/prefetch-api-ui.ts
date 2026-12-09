// Tautan unduhan (/api/...) tidak boleh di-prefetch router Next (prefetch muncul hanya di build produksi).
// Temuan 9 Des 2026: tombol CSV di /stok memakai <Link> → prefetch /api/ekspor/stok menggantung (networkidle tidak tercapai)
// dan berpotensi menjalankan ekspor di latar. Uji: buka halaman berisi tautan unduhan, catat prefetch ke /api.
// Jalankan terhadap build produksi (next start). Di dev server (tanpa prefetch) → TIDAK DIUJI.
import { chromium } from "@playwright/test";
import { masuk, UJI_URL } from "../e2e/bantu";

const RUTE = ["/stok", "/stok/riwayat", "/laporan/stok", "/admin/impor"];
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ baseURL: UJI_URL })).newPage();
  await masuk(p, "admin.demo");
  const prefetch: string[] = [];
  p.on("request", (r) => { if (r.headers()["next-router-prefetch"]) prefetch.push(new URL(r.url()).pathname); });
  for (const r of RUTE) { await p.goto(r, { waitUntil: "load" }); await p.waitForTimeout(3000); }
  await b.close();
  if (prefetch.length === 0) { console.log("TIDAK DIUJI tidak ada prefetch sama sekali (bukan build produksi?)"); process.exit(2); }
  const keApi = prefetch.filter((x) => x.startsWith("/api/"));
  console.log(`${keApi.length === 0 ? "LULUS" : "GAGAL"} Tidak ada prefetch ke /api (${prefetch.length} prefetch halaman diamati) ${[...new Set(keApi)].join(", ")}`);
  process.exit(keApi.length ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 300)); process.exit(1); });
