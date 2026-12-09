import { chromium, type Page } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const meluber = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
(async () => {
  await db.connect();
  const b = await chromium.launch();
  // Timekeeper (HP): catat ritase baru lalu ajukan perubahan dari halaman detailnya
  const ctxTk = await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 390, height: 844 }, isMobile: true });
  const tk = await ctxTk.newPage();
  tk.on("dialog", (d) => d.accept());
  await masuk(tk, "timekeeper.demo");
  await tk.goto("/insentif/ritase/baru");
  const unit = `UJI-KOR-${Date.now() % 1e6}`;
  const drv = tk.getByLabel("Driver");
  await drv.selectOption((await drv.locator("option").nth(1).getAttribute("value"))!);
  await tk.getByLabel("Unit").fill(unit);
  await tk.getByLabel("Jumlah rit").fill("3");
  await tk.getByRole("button", { name: /Simpan ritase/ }).click();
  await tk.waitForSelector("text=Ritase tercatat");
  const asli = (await db.query("SELECT id FROM ritase WHERE unit = $1", [unit])).rows[0].id;
  await tk.goto("/insentif");
  await tk.getByText(unit).locator("visible=true").first().click();
  await tk.waitForURL(new RegExp(`/insentif/ritase/${asli}`));
  cek("HP: klik baris daftar membuka detail", true);
  await tk.locator("summary", { hasText: "Ubah nilai ritase" }).click();
  await tk.getByLabel("Jumlah rit").fill("4");
  await tk.getByLabel("Alasan koreksi").fill("Satu rit terlewat (uji)");
  await tk.getByRole("button", { name: "Ajukan perubahan" }).click();
  await tk.waitForURL(/pesan=diajukan/);
  cek("HP: koreksi diajukan, status 'Koreksi diajukan'", await tk.getByText("Koreksi diajukan").first().isVisible());
  cek("HP: pengaju tidak bisa memutus sendiri", await tk.getByText(/tidak bisa menyetujui atau menolak dokumen yang Anda buat sendiri/).isVisible());
  cek("HP: detail tanpa meluber", (await meluber(tk)) <= 1, `${await meluber(tk)}px`);

  // Admin (desktop): dari Persetujuan → detail → setujui
  const ad = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
  ad.on("dialog", (d) => d.accept());
  await masuk(ad, "manajemen.demo");
  await ad.goto("/persetujuan");
  await ad.getByText(/Perubahan ritase/).first().click();
  await ad.waitForURL(new RegExp(`/insentif/ritase/${asli}`));
  cek("Manajemen (HP): antrean Persetujuan menautkan ke detail ritase", true);
  await ad.getByRole("button", { name: "Setujui" }).click();
  await ad.waitForURL(/pesan=diputus/);
  cek("Manajemen (HP): status asli menjadi Diganti", await ad.getByText("Diganti", { exact: true }).first().isVisible());
  const pengganti = (await db.query("SELECT id, jumlah_rit FROM ritase WHERE menggantikan_id = $1", [asli])).rows[0];
  await ad.getByRole("link", { name: /Lihat ritase pengganti/ }).click();
  await ad.waitForURL(new RegExp(pengganti.id));
  cek("pengganti tersimpan dengan nilai baru", pengganti?.jumlah_rit === 4 && ad.url().includes(pengganti.id));
  cek("pengganti berstatus Berlaku", await ad.getByText("Berlaku", { exact: true }).first().isVisible());

  // Timekeeper ajukan pembatalan pengganti; Admin menolak (wajib alasan)
  await tk.goto(`/insentif/ritase/${pengganti.id}`);
  await tk.locator("summary", { hasText: "Batalkan ritase" }).click();
  await tk.locator("details:has(summary:has-text('Batalkan ritase'))[open]").waitFor();
  await tk.getByLabel("Alasan pembatalan").fill("Uji penolakan");
  await tk.getByRole("button", { name: "Ajukan pembatalan" }).click();
  await tk.waitForURL(/pesan=diajukan/);
  await ad.goto(`/insentif/ritase/${pengganti.id}`);
  await ad.getByRole("button", { name: "Tolak" }).click();
  await ad.waitForSelector('[role="alert"]:has-text("alasan penolakan")');
  await ad.getByLabel("Catatan keputusan").fill("Ritase pengganti sudah benar");
  await ad.getByRole("button", { name: "Tolak" }).click();
  await ad.waitForURL(/pesan=diputus/);
  cek("tolak pembatalan → tetap Berlaku", await ad.getByText("Berlaku", { exact: true }).first().isVisible());

  // Total di daftar hanya menghitung ritase berlaku
  await ad.goto("/insentif");
  cek("daftar menyebut ritase diganti tidak dihitung", await ad.getByText(/dibatalkan\/diganti tidak dihitung/).isVisible());
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
