import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const B = process.env.BASE ?? "http://127.0.0.1:3100";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  for (let i = 0; i < 30; i++) { try { await fetch(B + "/masuk"); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const h = (await fetch(B + "/masuk")).headers;
  const csp = h.get("content-security-policy") ?? "";
  cek("produksi: CSP tanpa unsafe-eval", !!csp && !csp.includes("unsafe-eval"), csp.match(/script-src[^;]*/)?.[0]?.replace(/nonce-[^']+/, "nonce-…"));
  cek("produksi: CSP upgrade-insecure-requests + frame-ancestors", csp.includes("upgrade-insecure-requests") && /frame-ancestors 'none'/.test(csp), "");
  cek("produksi: HSTS", !!h.get("strict-transport-security"), h.get("strict-transport-security") ?? "");
  const b = await chromium.launch();
  const ctx = await b.newContext({ baseURL: B });
  const p = await ctx.newPage();
  await masuk(p, "gudang.demo").catch((e) => cek("masuk di produksi lokal (cookie Secure di http)", false, String(e).slice(0, 120)));
  const ck = await ctx.cookies();
  cek("produksi: cookie sesi Secure + HttpOnly", ck.some((c) => c.name === "ktu_sesi" && c.secure && c.httpOnly), ck.map((c) => `${c.name} secure=${c.secure}`).join(","));
  await b.close();
  console.log(hasil.join("\n"));
})();
