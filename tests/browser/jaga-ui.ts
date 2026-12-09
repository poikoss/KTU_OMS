// Peringatan perubahan belum disimpan (FormAksi jagaPerubahan): muncul bila isian diubah lalu halaman dimuat ulang;
// tidak muncul pada formulir yang belum disentuh (kontrol). Tidak mengirim formulir; tidak mengubah data.
import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ baseURL: "http://127.0.0.1:3000" });
  await masuk(await ctx.newPage(), "gudang.demo");
  let dialog = "";
  for (const rute of ["/stok/koreksi/baru", "/surat-jalan/baru", "/stok/masuk"]) {
    // Tab baru per rute: tab sebelumnya sengaja dibiarkan "kotor" (peringatan ditolak), sehingga tidak bisa dipakai pindah halaman.
    const p = await ctx.newPage();
    p.on("dialog", async (d) => { dialog = d.type(); await d.dismiss(); });
    await p.goto(rute); await p.waitForLoadState("networkidle");
    dialog = ""; await p.reload(); await p.waitForTimeout(500);
    cek(`${rute}: formulir bersih → tanpa peringatan (kontrol)`, dialog === "", dialog);
    await p.waitForLoadState("networkidle");
    await p.locator("main textarea, main input[type=text]").first().fill("uji perubahan");
    dialog = ""; await p.reload().catch(() => {}); await p.waitForTimeout(800);
    cek(`${rute}: isian diubah → peringatan beforeunload`, dialog === "beforeunload", dialog || "(tidak ada)");
  }
  await b.close();
  console.log(hasil.join("\n"));
  process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 400)); console.log(hasil.join("\n")); process.exit(1); });
