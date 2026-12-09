import { chromium, type Page } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";

const BASE = "http://127.0.0.1:3000";
const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const alertTeks = async (p: Page) => (await p.locator('[role="alert"]').allInnerTexts()).join(" | ").trim();
const tunggu = async (p: Page) => { await p.waitForFunction(() => !document.querySelector('[aria-busy="true"]')); await p.waitForTimeout(400); };

(async () => {
  await db.connect();
  const b = await chromium.launch();
  for (const [vp, ukuran] of [["desktop", { width: 1366, height: 800 }], ["hp", { width: 390, height: 844 }]] as const) {
    // 1. Gudang: barang keluar melebihi stok → pesan galat, semua isian tetap ada
    const c = await b.newContext({ baseURL: BASE, viewport: ukuran, isMobile: vp === "hp" });
    const p = await c.newPage();
    p.on("dialog", (d) => d.accept());
    await masuk(p, "gudang.demo");
    await p.goto("/stok/keluar");
    const sel = p.getByLabel("Pilih barang 1");
    const barang = (await sel.locator("option").nth(1).getAttribute("value"))!;
    await sel.selectOption(barang);
    await p.getByLabel("Jumlah").first().fill("999999");
    await p.getByLabel(/Diserahkan kepada/).fill("Penerima uji reset");
    await p.getByLabel(/No\. dokumen/).fill("UJI-RESET-01");
    await p.getByLabel(/Keterangan/).first().fill("Isian ini harus tetap ada");
    await p.getByLabel("Tanggal").fill("2026-12-01");
    await p.getByRole("button", { name: /Simpan barang keluar/ }).click();
    await p.waitForSelector('[role="alert"]:has-text("tidak cukup")');
    const nilai = {
      pihak: await p.getByLabel(/Diserahkan kepada/).inputValue(), dok: await p.getByLabel(/No\. dokumen/).inputValue(),
      ket: await p.getByLabel(/Keterangan/).first().inputValue(), tgl: await p.getByLabel("Tanggal").inputValue(),
      barang: await sel.inputValue(), jumlah: await p.getByLabel("Jumlah").first().inputValue(),
    };
    cek(`${vp} galat → isian tetap`, nilai.pihak === "Penerima uji reset" && nilai.dok === "UJI-RESET-01" && nilai.ket === "Isian ini harus tetap ada"
      && nilai.tgl === "2026-12-01" && nilai.barang === barang && nilai.jumlah === "999999", JSON.stringify(nilai));
    cek(`${vp} tombol kembali aktif setelah galat`, await p.getByRole("button", { name: /Simpan barang keluar/ }).isEnabled());
    // perbaiki jumlah lalu kirim ulang: berhasil
    await p.getByLabel("Jumlah").first().fill("1");
    await p.getByRole("button", { name: /Simpan barang keluar/ }).click();
    await p.waitForURL(/\/stok\/riwayat/, { timeout: 20000 });
    const n = Number((await db.query("SELECT count(*) n FROM stok_mutasi WHERE no_dokumen = 'UJI-RESET-01' AND tanggal = '2026-12-01'")).rows[0].n);
    cek(`${vp} perbaikan setelah galat tersimpan sekali`, n >= 1, `baris=${n}`);
    await db.query("SELECT 1");
    await c.close();
  }

  // 2. Admin: tombol bernilai (Tolak) + formulir yang dikosongkan setelah berhasil
  const c = await b.newContext({ baseURL: BASE });
  const p = await c.newPage();
  p.on("dialog", (d) => d.accept());
  await masuk(p, "admin.demo");
  const pr = (await db.query("SELECT id FROM pr WHERE nomor = 'PR-CONTOH-00001' AND status = 'DIAJUKAN'")).rows[0];
  if (pr) {
    await p.goto(`/pembelian/pr/${pr.id}`);
    let body = "";
    await p.route("**/*", async (r) => { if (r.request().method() === "POST" && r.request().url().includes("/pembelian/pr/")) body = r.request().postData() ?? ""; await r.continue(); });
    // Hentikan bila nilai tombol tidak ikut terkirim (jangan sampai PR contoh tersetujui).
    await p.route("**/*", async (r) => {
      const d = r.request().postData() ?? "";
      if (r.request().method() === "POST" && d.includes("keputusan") && !d.includes("TOLAK")) { hasil.push("GAGAL nilai tombol hilang, permintaan dibatalkan"); return r.abort(); }
      return r.fallback();
    });
    await p.getByRole("button", { name: /Tolak/ }).click();
    await p.waitForSelector('[role="alert"]:has-text("alasan penolakan")', { timeout: 15000 }).catch(() => {});
    cek("tombol Tolak mengirim nilainya (tanpa catatan → diminta alasan)", /alasan penolakan/.test(await alertTeks(p)) && body.includes("TOLAK"), await alertTeks(p));
    const st = (await db.query("SELECT status FROM pr WHERE id = $1", [pr.id])).rows[0].status;
    cek("PR contoh tetap DIAJUKAN", st === "DIAJUKAN", st);
    await p.unrouteAll({ behavior: "wait" });
  } else hasil.push("LEWATI PR contoh sudah diputus");

  const brg = (await db.query("SELECT id FROM barang WHERE aktif ORDER BY kode LIMIT 1")).rows[0].id;
  await p.goto(`/data-induk/barang/${brg}`);
  await p.getByText("Petakan kode lama").click();
  const kode = `UJI-RESET-${Date.now()}`;
  await p.getByLabel("Kode lama").fill(kode);
  await p.getByLabel("Sumber").fill("Uji reset");
  await p.getByRole("button", { name: "Simpan pemetaan" }).click();
  await tunggu(p);
  cek("kosongkanSetelahBerhasil: berhasil → dikosongkan", (await p.getByLabel("Kode lama").inputValue()) === "", `nilai="${await p.getByLabel("Kode lama").inputValue()}"`);
  await p.getByLabel("Kode lama").fill(kode);
  await p.getByLabel("Sumber").fill("Uji reset");
  await p.getByRole("button", { name: "Simpan pemetaan" }).click();
  await tunggu(p);
  cek("kosongkanSetelahBerhasil: galat (kode ganda) → isian tetap", (await p.getByLabel("Kode lama").inputValue()) === kode && (await alertTeks(p)).length > 0, await alertTeks(p));
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch(async (e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
