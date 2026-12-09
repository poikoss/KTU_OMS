import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  const b = await chromium.launch();
  const buka = async (login: string, hp = false) => { const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage(); await masuk(p, login); return p; };
  const p = await buka("beli.demo");
  // Memakai PO contoh yang sudah dibuat sebelumnya (tidak menambah data lagi).
  const id = process.env.PO_ID!;
  const g = await buka("gudang.demo", true);
  await g.goto(`/pembelian/po/${id}`);
  const tg = await g.locator("main").innerText();
  cek("Gudang Pusat (HP): detail PO tujuan gudangnya tampil, tanpa vendor/harga", tg.includes("Gudang Pusat") && tg.includes("SISA DITUNGGU") && !tg.includes("Vendor Contoh Sejahtera"));
  await g.goto("/pembelian/po");
  const tl = await g.locator("main").innerText();
  cek("Gudang: PO muncul di daftar tanpa kolom vendor", /PO-/.test(tl) && !tl.includes("Vendor Contoh Sejahtera"));
  await p.goto("/pembelian/po");
  cek("Purchasing: daftar PO menampilkan vendor", (await p.locator("main").innerText()).includes("Vendor Contoh Sejahtera"));
  const s = await buka("site.demo");
  await s.goto(`/pembelian/po/${id}`);
  cek("PIC Site Utara: PO tidak dapat dibuka", !(await s.locator("body").innerText()).includes("Vendor Contoh Sejahtera"));
  const m = await buka("manajemen.demo", true);
  await m.goto("/persetujuan");
  // Harapan bergantung pada status PO saat ini: menunggu → ada di antrean; sudah diputus → tidak ada.
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const po = (await db.query("SELECT nomor, status FROM po WHERE id = $1", [id])).rows[0];
  await db.end();
  const adaDiAntrean = (await m.locator("main").innerText()).includes(po.nomor);
  if (po.status === "DIAJUKAN") cek("Manajemen (HP): ajuan PO tampil di antrean", adaDiAntrean, po.nomor);
  else cek(`Manajemen (HP): PO berstatus ${po.status} tidak lagi di antrean`, !adaDiAntrean, po.nomor);
  await b.close();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(String(e).slice(0, 400)); console.log(hasil.join("\n")); process.exit(1); });
