import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const B = "http://127.0.0.1:3000";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  // 1) tanpa sesi
  for (const u of ["/", "/stok", "/admin/akun", "/insentif", "/persetujuan", "/api/ekspor/posisi-stok", "/api/impor/templat/barang", "/api/impor/00000000-0000-0000-0000-000000000000/asli"]) {
    const r = await fetch(B + u, { redirect: "manual" });
    const loc = r.headers.get("location") ?? "";
    cek(`tanpa sesi ${u} → tidak membocorkan isi`, (r.status >= 300 && r.status < 400 && loc.includes("/masuk")) || r.status === 401 || r.status === 403, `${r.status} ${loc}`);
  }
  // 2) header keamanan
  const h = (await fetch(B + "/masuk")).headers;
  for (const k of ["content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"]) cek(`header ${k}`, !!h.get(k), (h.get(k) ?? "").slice(0, 80));
  cek("tanpa X-Powered-By", !h.get("x-powered-by"));
  const csp = h.get("content-security-policy") ?? "";
  // Server dev sengaja memakai 'unsafe-eval' (src/proxy.ts, hanya NODE_ENV=development); larangannya diuji di probe-prod.ts.
  cek("CSP script tanpa unsafe-inline (unsafe-eval diuji di probe-prod)", !!csp && !/script-src[^;]*'unsafe-inline'(?![^;]*nonce)/.test(csp), csp.match(/script-src[^;]*/)?.[0]?.replace(/nonce-[^']+/, "nonce-…") ?? "");
  // 3) cookie sesi
  const b = await chromium.launch();
  const ctx = await b.newContext({ baseURL: B });
  const p = await ctx.newPage();
  await masuk(p, "gudang.demo");
  const ck = (await ctx.cookies()).filter((c) => /sesi|session/i.test(c.name));
  cek("cookie sesi HttpOnly + SameSite", ck.length > 0 && ck.every((c) => c.httpOnly && c.sameSite !== "None"), ck.map((c) => `${c.name} httpOnly=${c.httpOnly} sameSite=${c.sameSite} secure=${c.secure}`).join("; "));
  // 4) sesi palsu
  const palsu = await fetch(B + "/stok", { redirect: "manual", headers: { cookie: `${ck[0]?.name}=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` } });
  cek("token sesi palsu ditolak", palsu.status >= 300 && palsu.status < 400, `${palsu.status} ${palsu.headers.get("location")}`);
  // 5) karyawan gudang membuka API ekspor (tanpa izin ekspor)
  const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const ex = await fetch(B + "/api/ekspor/posisi-stok", { redirect: "manual", headers: { cookie } });
  cek("gudang tanpa izin ekspor ditolak di API", ex.status === 403 || (ex.status >= 300 && ex.status < 400), String(ex.status));
  const tp = await fetch(B + "/api/impor/templat/barang", { redirect: "manual", headers: { cookie } });
  cek("gudang tanpa izin impor ditolak di API templat", tp.status === 403 || (tp.status >= 300 && tp.status < 400), String(tp.status));
  // 6) CSRF: server action dikirim dari Origin asing
  await p.goto("/stok/masuk");
  const aksiId = await p.evaluate(() => (document.querySelector('form input[name^="$ACTION_ID_"]') as HTMLInputElement | null)?.name ?? null);
  const html = await p.content();
  const nextAction = aksiId?.replace("$ACTION_ID_", "") ?? (html.match(/"\$ACTION_ID_([a-f0-9]+)"/)?.[1] ?? null);
  if (nextAction) {
    const fd = new FormData(); fd.append(`$ACTION_ID_${nextAction}`, "");
    const r = await fetch(B + "/stok/masuk", { method: "POST", body: fd, redirect: "manual", headers: { cookie, origin: "https://penyerang.contoh", "next-action": nextAction } });
    const t = await r.text();
    cek("server action dari Origin asing ditolak (CSRF)", r.status >= 400 || /Invalid Server Actions request|origin/i.test(t), `${r.status} ${t.slice(0, 120).replace(/\s+/g, " ")}`);
  } else hasil.push("INFO uji CSRF dev dilewati: formulir klien tidak memuat $ACTION_ID_; uji CSRF berlaku ada di probe-csrf.ts (build produksi)");
  await b.close();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
