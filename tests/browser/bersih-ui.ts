import { chromium } from "@playwright/test";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { masuk, ENV } from "../e2e/bantu";
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  // Pembersihan dipicu kiriman formulir paling sering sekali per jam per proses server (JEDA_BERSIH_MS di src/lib/halaman.ts).
  // Bila sudah berjalan < 1 jam lalu, uji ini tidak bisa membuktikan apa pun: laporkan TIDAK DIUJI (bukan lulus), jangan sisipkan token.
  const terakhir = (await db.query("SELECT max(waktu) AS w FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi'")).rows[0].w as Date | null;
  if (terakhir && Date.now() - new Date(terakhir).getTime() < 60 * 60 * 1000) {
    console.log(`TIDAK DIUJI pembersihan terakhir ${new Date(terakhir).toISOString()} (< 1 jam); jalankan ulang setelah jeda atau setelah server dev dimulai ulang`);
    await db.end(); process.exit(2);
  }
  const uid = (await db.query("SELECT id FROM pengguna WHERE login_id = 'gudang.demo'")).rows[0].id;
  const lama = randomUUID();
  await db.query("INSERT INTO kunci_aksi (kunci, pengguna_id, dibuat_pada) VALUES ($1,$2, now() - interval '8 days')", [lama, uid]);
  const auditSebelum = Number((await db.query("SELECT count(*) n FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi'")).rows[0].n);
  const b = await chromium.launch();
  const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000" })).newPage();
  p.on("dialog", (d) => d.accept());
  await masuk(p, "gudang.demo");
  await p.goto("/stok/keluar");
  const sel = p.getByLabel("Pilih barang 1");
  await sel.selectOption((await sel.locator("option").nth(1).getAttribute("value"))!);
  await p.getByLabel("Jumlah").first().fill("999999");
  await p.getByRole("button", { name: /Simpan barang keluar/ }).click();
  await p.waitForSelector('[role="alert"]:has-text("tidak cukup")');
  await p.waitForTimeout(2000);
  const ada = (await db.query("SELECT 1 FROM kunci_aksi WHERE kunci = $1", [lama])).rowCount;
  const auditSesudah = Number((await db.query("SELECT count(*) n FROM audit_log WHERE aksi = 'sistem.bersih_kunci_aksi'")).rows[0].n);
  console.log(ada === 0 ? "LULUS token lama terhapus setelah kiriman formulir" : "GAGAL token lama masih ada");
  console.log(auditSesudah > auditSebelum ? "LULUS tercatat di audit" : "GAGAL audit tidak bertambah");
  const total = (await db.query("SELECT count(*) n, count(*) FILTER (WHERE dibuat_pada < now() - interval '7 days') kedaluwarsa FROM kunci_aksi")).rows[0];
  console.log("kunci_aksi dev:", total);
  await b.close(); await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
