import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, dbUji, UJI_URL } from "../e2e/bantu";

const BASE = UJI_URL;
const db = new Client(dbUji("ktu_owner"));
const hitung = async (tag: string) => Number((await db.query("SELECT count(*) AS n FROM stok_mutasi WHERE no_dokumen = $1", [tag])).rows[0].n);
const hasil: string[] = [];
const cek = (nama: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${nama} ${info}`);

async function isiMasuk(p: import("@playwright/test").Page, tag: string) {
  await p.goto("/stok/masuk");
  const sel = p.getByLabel("Pilih barang 1");
  const v = await sel.locator("option").nth(1).getAttribute("value");
  await sel.selectOption(v!);
  await p.getByLabel("Jumlah").first().fill("1");
  await p.getByLabel(/No\. dokumen/).fill(tag);
}

(async () => {
  await db.connect();
  const b = await chromium.launch();
  for (const [nama, vp] of [["desktop", { width: 1366, height: 800 }], ["hp", { width: 390, height: 844 }]] as const) {
    const ctx = await b.newContext({ baseURL: BASE, viewport: vp, isMobile: nama === "hp" });
    const p = await ctx.newPage();
    let dialog = 0;
    p.on("dialog", (d) => { dialog++; d.accept(); });
    await masuk(p, "gudang.demo");

    // (a) klik ganda tombol simpan
    const t1 = `UJI-DBL-${nama}-${Date.now()}`;
    await isiMasuk(p, t1);
    await p.getByRole("button", { name: /Simpan barang masuk/ }).dblclick();
    await p.waitForURL(/\/stok\/riwayat/, { timeout: 20000 });
    await p.waitForTimeout(1500);
    cek(`${nama} klik ganda`, (await hitung(t1)) === 1, `baris=${await hitung(t1)}`);

    // (b) tiga kali submit beruntun lewat skrip (Enter berulang / bot)
    const t2 = `UJI-TRI-${nama}-${Date.now()}`;
    await isiMasuk(p, t2);
    await p.evaluate(() => { const f = document.querySelector("form:has(button[type=submit])") as HTMLFormElement; f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
    await p.waitForURL(/\/stok\/riwayat/, { timeout: 20000 });
    await p.waitForTimeout(1500);
    cek(`${nama} submit x3`, (await hitung(t2)) === 1, `baris=${await hitung(t2)}`);

    // (c) kiriman sah berikutnya tetap jalan (token baru)
    const t3 = `UJI-LAGI-${nama}-${Date.now()}`;
    await isiMasuk(p, t3);
    await p.getByRole("button", { name: /Simpan barang masuk/ }).click();
    await p.waitForURL(/\/stok\/riwayat/, { timeout: 20000 });
    cek(`${nama} kiriman sah berikutnya`, (await hitung(t3)) === 1);
    hasil.push(`  info: dialog konfirmasi muncul ${dialog}x`);
    await ctx.close();
  }

  // (d) Admin: simpan perubahan dua kali di halaman yang sama (redirect ke halaman itu sendiri)
  const ctx = await b.newContext({ baseURL: BASE });
  const p = await ctx.newPage();
  await masuk(p, "admin.demo");
  const sat = (await db.query("SELECT id, nama FROM satuan WHERE kode LIKE 'UIA%' ORDER BY kode LIMIT 1")).rows[0];
  if (!sat) {
    // Satuan uji 'UIA*' berasal dari uji impor di database pengembangan; tidak ada di seed bersih.
    hasil.push("TIDAK DIUJI (d) simpan ganda Admin — data satuan uji 'UIA*' tidak ada di database ini");
    await b.close(); await db.end();
    console.log(hasil.join("\n"));
    process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 2);
  }
  for (const n of [1, 2]) {
    await p.goto(`/data-induk/satuan/${sat.id}`);
    const namaBaru = `Satuan uji impor ${n}`;
    await p.getByLabel("Nama").fill(namaBaru);
    await p.getByRole("button", { name: "Simpan perubahan" }).click();
    await p.waitForURL(/pesan=disimpan/);
    await p.waitForTimeout(800);
    const now = (await db.query("SELECT nama FROM satuan WHERE id = $1", [sat.id])).rows[0].nama;
    const galat = await p.locator('[role="alert"]').allInnerTexts();
    cek(`admin simpan ke-${n} di halaman yang sama`, now === namaBaru && !galat.some((g) => /sudah dikirim/.test(g)), `nama=${now}`);
  }
  // kedua kali tanpa reload: halaman sudah di ?pesan=disimpan, ubah lagi langsung
  await p.getByLabel("Nama").fill(sat.nama);
  await p.getByRole("button", { name: "Simpan perubahan" }).click();
  await p.waitForTimeout(2500);
  const akhir = (await db.query("SELECT nama FROM satuan WHERE id = $1", [sat.id])).rows[0].nama;
  cek("admin simpan lagi tanpa memuat ulang (dikembalikan ke nama awal)", akhir === sat.nama, `nama=${akhir}`);
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch(async (e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
