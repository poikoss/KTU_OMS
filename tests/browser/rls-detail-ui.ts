import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const poPusat = (await db.query(`SELECT po.id, v.nama AS vendor FROM po JOIN vendor v ON v.id = po.vendor_id JOIN gudang g ON g.id = po.gudang_tujuan_id
    WHERE g.kode = (SELECT g2.kode FROM pengguna_peran pp JOIN gudang g2 ON g2.id = pp.gudang_id JOIN pengguna u ON u.id = pp.pengguna_id WHERE u.login_id = 'gudang.demo' LIMIT 1) ORDER BY po.dibuat_pada DESC LIMIT 1`)).rows[0];
  const poLain = (await db.query(`SELECT po.id FROM po WHERE po.site_tujuan_id NOT IN (SELECT g.site_id FROM pengguna_peran pp JOIN gudang g ON g.id = pp.gudang_id JOIN pengguna u ON u.id = pp.pengguna_id WHERE u.login_id = 'gudang.demo') LIMIT 1`)).rows[0];
  const prUtara = (await db.query("SELECT pr.id FROM pr JOIN site s ON s.id = pr.site_id WHERE s.kode = 'UTARA' LIMIT 1")).rows[0];
  const prLain = (await db.query("SELECT pr.id FROM pr JOIN site s ON s.id = pr.site_id WHERE s.kode <> 'UTARA' LIMIT 1")).rows[0];
  const b = await chromium.launch();
  const buka = async (login: string, hp = false) => { const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage(); await masuk(p, login); return p; };
  const g = await buka("gudang.demo", true);
  if (poPusat) {
    await g.goto(`/pembelian/po/${poPusat.id}`);
    const t = await g.locator("main").innerText();
    // B4: identitas vendor hanya untuk pemegang harga.lihat; Logistik Gudang melihat PO tanpa nama vendor.
    cek("Gudang (HP): PO gudangnya tampil", !/tidak ditemukan|404/i.test(t));
    cek("Gudang (HP): nama vendor disembunyikan (B4)", !t.includes(poPusat.vendor), poPusat.vendor);
  } else cek("ada PO untuk gudang demo", false);
  if (poLain) {
    await g.goto(`/pembelian/po/${poLain.id}`);
    cek("Gudang: PO site lain tidak ditemukan", /tidak ditemukan|404/i.test(await g.locator("body").innerText()));
  }
  const s = await buka("site.demo");
  if (prUtara) { await s.goto(`/pembelian/pr/${prUtara.id}`); cek("PIC Utara: PR site-nya tampil", !/tidak ditemukan|404/i.test(await s.locator("main").innerText())); }
  if (prLain) { await s.goto(`/pembelian/pr/${prLain.id}`); cek("PIC Utara: PR site lain tidak ditemukan", /tidak ditemukan|404/i.test(await s.locator("body").innerText())); }
  const m = await buka("manajemen.demo", true);
  await m.goto("/persetujuan");
  const ant = await m.locator("main").innerText();
  const nPO = Number((await db.query("SELECT count(*) FROM po_revisi WHERE status = 'DIAJUKAN'")).rows[0].count);
  // Tanpa ajuan PO di DB, pemeriksaan ini tidak membuktikan apa pun: laporkan TIDAK DIUJI, bukan LULUS.
  if (nPO === 0) hasil.push("TIDAK DIUJI Manajemen (HP): antrean Persetujuan memuat ajuan PO — tidak ada ajuan PO berstatus DIAJUKAN di DB");
  else cek("Manajemen (HP): antrean Persetujuan memuat ajuan PO", /Purchase order|PO-/i.test(ant), `ajuan PO di DB: ${nPO}`);
  const bl = await buka("beli.demo");
  await bl.goto("/pembelian/vendor");
  cek("Purchasing: daftar vendor tampil", (await bl.locator("main table tbody tr, main li").count()) > 0);
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
