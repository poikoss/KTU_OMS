import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  await db.connect();
  const b = await chromium.launch();
  const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000" })).newPage();
  p.on("dialog", (d) => d.accept());
  await masuk(p, "admin.demo");
  const sisa = (await db.query("SELECT id FROM impor_batch WHERE nama_file = 'satuan-uji.csv' AND status = 'TERVALIDASI'")).rows[0];
  if (sisa) { await p.goto(`/admin/impor/${sisa.id}`); }
  else {
  await p.goto("/admin/impor/baru?jenis=satuan");
  const kode = `UR${Date.now().toString(36).toUpperCase()}`.slice(0, 12);
  // galat tingkat berkas: struktur salah → pesan galat, pilihan jenis tetap
  await p.getByLabel(/Berkas/).setInputFiles({ name: "salah.csv", mimeType: "text/csv", buffer: Buffer.from("kolom_asing\nx\n") });
  await p.getByRole("button", { name: /Unggah/ }).click();
  await p.waitForSelector('[role="alert"]:not(:empty)', { timeout: 20000 });
  cek("unggah berkas salah → galat tampil", (await p.locator('[role="alert"]').allInnerTexts()).join(" ").includes("tidak dikenal"));
  // unggah benar → menuju halaman batch
  await p.getByLabel(/Berkas/).setInputFiles({ name: "satuan-uji.csv", mimeType: "text/csv", buffer: Buffer.from(`kode,nama\n${kode},Satuan uji reset\n`) });
  await p.getByRole("button", { name: /Unggah/ }).click();
  await p.waitForURL(/\/admin\/impor\/[0-9a-f-]{36}/, { timeout: 20000 });
  cek("unggah berkas benar (FormData berisi file) → staging", true, p.url());
  }
  await p.locator("summary", { hasText: /Batalkan/ }).first().click().catch(() => {});
  // batalkan: alasan terlalu pendek → galat, alasan tetap; lalu alasan sah → DIBATALKAN
  const alasan = p.getByLabel("Alasan pembatalan");
  await alasan.fill("abc");
  await alasan.evaluate((e) => e.removeAttribute("minlength"));
  await p.getByRole("button", { name: "Batalkan batch" }).click();
  await p.waitForTimeout(2500);
  cek("batal dengan alasan pendek → isian tetap", (await alasan.inputValue()) === "abc", (await p.locator('[role="alert"]').allInnerTexts()).join(" | "));
  await alasan.fill("Uji regresi reset formulir");
  await p.getByRole("button", { name: "Batalkan batch" }).click();
  await p.waitForTimeout(2500);
  const st = (await db.query("SELECT status FROM impor_batch WHERE nama_file = 'satuan-uji.csv' ORDER BY diunggah_pada DESC LIMIT 1")).rows[0]?.status;
  cek("batch dibatalkan", st === "DIBATALKAN", st);
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
