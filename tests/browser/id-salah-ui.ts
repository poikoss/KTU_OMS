import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
// ID tidak sah / tidak ada di URL detail harus 404, bukan galat server (500).
let gagal = 0;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ baseURL: "http://127.0.0.1:3000" }); const p = await ctx.newPage();
  await masuk(p, "admin.demo");
  const rute = ["/pembelian/po/X","/pembelian/pr/X","/surat-jalan/X","/stok/koreksi/X","/karyawan/X","/admin/akun/X","/admin/audit/X","/admin/impor/X","/data-induk/barang/X","/data-induk/gudang/X","/data-induk/site/X","/data-induk/satuan/X","/data-induk/kategori/X","/pembelian/vendor/X","/insentif/ritase/X","/insentif/periode/X","/pembelian/po/X/terima","/pembelian/po/X/faktur","/laporan/tidakada"];
  for (const id of ["bukan-uuid", "00000000-0000-4000-8000-000000000000", "99999999999"]) for (const r of rute) {
    const res = await p.goto(r.replace("X", id)); const t = await p.locator("body").innerText();
    const s = res?.status(); if (s !== 404) { gagal++; console.log("GAGAL", s, r.replace("X", id), t.slice(0, 60).replace(/\s+/g, " ")); }
  }
  console.log(gagal ? `GAGAL ${gagal}` : "LULUS semua rute detail 404 untuk ID tidak sah"); await b.close(); process.exit(gagal ? 1 : 0);
})();

