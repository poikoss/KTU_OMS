import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, dbUji, UJI_URL } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  if (!process.env.PO_ID) { console.log("TIDAK DIUJI PO_ID tidak diberikan (PO contoh dibuat dengan tests/browser/buat-po-ui.ts)"); process.exit(2); }
  const b = await chromium.launch();
  const buka = async (login: string, hp = false) => { const p = await (await b.newContext({ baseURL: UJI_URL, viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage(); await masuk(p, login); return p; };
  const p = await buka("beli.demo");
  // Memakai PO contoh yang sudah dibuat sebelumnya (tidak menambah data lagi).
  const id = process.env.PO_ID!;
  // Nama vendor PO dibaca dari database (bukan nama tetap), agar cek "tanpa vendor" tidak lulus tanpa arti di database lain.
  const dbv = new Client(dbUji("ktu_owner"));
  await dbv.connect();
  const vendor = (await dbv.query("SELECT v.nama FROM po p JOIN vendor v ON v.id = p.vendor_id WHERE p.id = $1", [id])).rows[0]?.nama as string;
  await dbv.end();
  if (!vendor) { console.log("TIDAK DIUJI PO_ID tidak ditemukan"); await b.close(); process.exit(2); }
  const g = await buka("gudang.demo", true);
  await g.goto(`/pembelian/po/${id}`);
  const tg = await g.locator("main").innerText();
  cek("Gudang Pusat (HP): detail PO tujuan gudangnya tampil, tanpa vendor/harga", tg.includes("Gudang Pusat") && tg.includes("SISA DITUNGGU") && !tg.includes(vendor));
  await g.goto("/pembelian/po");
  const tl = await g.locator("main").innerText();
  cek("Gudang: PO muncul di daftar tanpa kolom vendor", /PO-/.test(tl) && !tl.includes(vendor));
  await p.goto("/pembelian/po");
  cek("Purchasing: daftar PO menampilkan vendor", (await p.locator("main").innerText()).includes(vendor), vendor);
  const s = await buka("site.demo");
  await s.goto(`/pembelian/po/${id}`);
  cek("PIC Site Utara: PO tidak dapat dibuka", !(await s.locator("body").innerText()).includes(vendor));
  const m = await buka("manajemen.demo", true);
  await m.goto("/persetujuan");
  // Harapan bergantung pada status PO saat ini: menunggu → ada di antrean; sudah diputus → tidak ada.
  const db = new Client(dbUji("ktu_owner"));
  await db.connect();
  const po = (await db.query("SELECT nomor, status FROM po WHERE id = $1", [id])).rows[0];
  await db.end();
  const adaDiAntrean = (await m.locator("main").innerText()).includes(po.nomor);
  if (po.status === "DIAJUKAN") cek("Manajemen (HP): ajuan PO tampil di antrean", adaDiAntrean, po.nomor);
  else cek(`Manajemen (HP): PO berstatus ${po.status} tidak lagi di antrean`, !adaDiAntrean, po.nomor);
  await b.close();
  console.log(hasil.join("\n"));
  process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 400)); console.log(hasil.join("\n")); process.exit(1); });
