import { chromium, type Page } from "@playwright/test";
import { masuk } from "../e2e/bantu";
// Tautan buntu: setiap peran membuka menu & halaman yang ditautkan (2 tingkat), lalu semua <a href> internal
// yang terlihat diperiksa. 404/500 = temuan. Hanya GET; tidak mengirim formulir; unduhan (/api/) dilewati.
const PERAN = (process.env.PERAN ?? "admin.demo,manajemen.demo,gudang.demo,site.demo,beli.demo,timekeeper.demo,hr.demo").split(",");
const B = "http://127.0.0.1:3000";
(async () => {
  const b = await chromium.launch();
  const temuan: string[] = [];
  let total = 0;
  for (const login of PERAN) {
    const ctx = await b.newContext({ baseURL: B, viewport: { width: 1440, height: 900 } });
    const p: Page = await ctx.newPage();
    await masuk(p, login);
    const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const dikunjungi = new Set<string>(), diperiksa = new Map<string, number>();
    const antre: [string, number][] = [["/", 0]];
    while (antre.length) {
      const [u, tingkat] = antre.shift()!;
      if (dikunjungi.has(u)) continue;
      dikunjungi.add(u);
      await p.goto(u, { waitUntil: "domcontentloaded" });
      const hrefs = await p.$$eval("a[href]", (as) => as.filter((a) => (a as HTMLElement).offsetParent !== null || a.closest("#nc-drawer")).map((a) => a.getAttribute("href")!));
      for (const h of new Set(hrefs)) {
        if (!h.startsWith("/") || h.startsWith("/api/") || h.startsWith("//")) continue;
        const kunci = h.split("#")[0];
        if (!diperiksa.has(kunci)) {
          const r = await fetch(B + kunci, { headers: { cookie }, redirect: "manual" });
          diperiksa.set(kunci, r.status); total++;
          if (r.status >= 400) temuan.push(`${login}: ${kunci} → ${r.status} (dari ${u})`);
        }
        const path = kunci.split("?")[0];
        if (tingkat < 2 && diperiksa.get(kunci)! < 300 && !dikunjungi.has(kunci) && dikunjungi.size < 120 && !/\/(baru|terima|faktur|nota|retur|revisi)$/.test(path)) antre.push([kunci, tingkat + 1]);
      }
    }
    console.log(`${login}: ${dikunjungi.size} halaman dibuka, ${diperiksa.size} tautan diperiksa`);
    await ctx.close();
  }
  await b.close();
  console.log(temuan.length ? `GAGAL ${temuan.length} tautan buntu\n${temuan.join("\n")}` : `LULUS ${total} tautan, tidak ada 404/500`);
  process.exit(temuan.length ? 1 : 0);
})();
