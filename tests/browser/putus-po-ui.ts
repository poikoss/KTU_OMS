// Persetujuan PO lewat browser setelah maker-checker ditegakkan database (migrasi 017).
import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  const id = process.env.PO_ID!;
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const status = async () => (await db.query("SELECT status FROM po WHERE id = $1", [id])).rows[0].status;
  // Tanpa PO berstatus DIAJUKAN, skrip ini tidak bisa menguji maker-checker: berhenti sebagai TIDAK DIUJI (kode 2), bukan lulus.
  if (!id || (await db.query("SELECT 1 FROM po WHERE id = $1 AND status = 'DIAJUKAN'", [id])).rowCount === 0) {
    console.log("TIDAK DIUJI PO_ID kosong atau PO tidak berstatus DIAJUKAN; buat dengan tests/browser/buat-po-ui.ts");
    await db.end(); process.exit(2);
  }
  cek("PO contoh masih menunggu persetujuan", (await status()) === "DIAJUKAN");
  const b = await chromium.launch();
  const buka = async (login: string, hp = false) => { const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage(); p.on("dialog", (d) => d.accept()); await masuk(p, login); return p; };
  const beli = await buka("beli.demo");
  await beli.goto(`/pembelian/po/${id}`);
  cek("Pembuat PO (Purchasing) tidak mendapat tombol setujui", (await beli.getByRole("button", { name: /Setujui/ }).count()) === 0);
  // Maker-checker di lapis database (bukan hanya tombol tersembunyi): pembuat PO mencoba memutus revisinya sendiri
  // langsung lewat SQL sebagai ktu_app dengan identitasnya. Selalu di-ROLLBACK, jadi tidak mengubah data walau lolos.
  const app = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_app", password: ENV.KTU_APP_PASSWORD, database: "ktu_oms" });
  await app.connect();
  const pembuat = (await db.query("SELECT p.dibuat_oleh AS id, u.login_id FROM po p JOIN pengguna u ON u.id = p.dibuat_oleh WHERE p.id = $1", [id])).rows[0];
  const cobaPutus = async (uid: string) => {
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.user_id', $1, true)", [uid]);
      const r = await app.query("UPDATE po_revisi SET status = 'DISETUJUI', diputus_oleh = $2, diputus_pada = now() WHERE po_id = $1 AND status = 'DIAJUKAN'", [id, uid]);
      return `baris:${r.rowCount}`;
    } catch (e) { return (e as Error).message; } finally { await app.query("ROLLBACK"); }
  };
  const mandiri = await cobaPutus(pembuat.id);
  cek(`Pembuat (${pembuat.login_id}) tidak bisa memutus PO sendiri lewat SQL (RLS)`, /row-level security|baris:0/.test(mandiri), mandiri.slice(0, 80));
  // Kontrol positif: SQL yang sama oleh penyetuju yang ditugaskan berhasil (lalu di-ROLLBACK) — membuktikan penolakan di atas bukan karena SQL salah.
  const mgrId = (await db.query("SELECT id FROM pengguna WHERE login_id = 'manajemen.demo'")).rows[0].id;
  const kontrol = await cobaPutus(mgrId);
  cek("Kontrol: Manajemen yang ditugaskan bisa (di-ROLLBACK)", kontrol === "baris:1", kontrol.slice(0, 80));
  await app.end();
  cek("PO masih DIAJUKAN setelah percobaan pembuat", (await status()) === "DIAJUKAN");
  const m = await buka("manajemen.demo", true);
  await m.goto(`/pembelian/po/${id}`);
  await m.getByRole("button", { name: /Setujui & terbitkan/ }).click();
  for (let i = 0; i < 20 && (await status()) === "DIAJUKAN"; i++) await m.waitForTimeout(500);
  cek("Manajemen (HP, ditugaskan PO) menyetujui → PO TERBIT", (await status()) === "TERBIT", await status());
  const j = (await db.query("SELECT count(*)::int AS n FROM persetujuan WHERE dokumen_id IN (SELECT id FROM po_revisi WHERE po_id = $1) AND aksi = 'SETUJUI'", [id])).rows[0].n;
  cek("Jejak persetujuan tercatat atas nama penyetuju", j === 1, String(j));
  const g = await buka("gudang.demo", true);
  await g.goto(`/pembelian/po/${id}`);
  cek("Gudang Pusat (HP) melihat PO terbit & bisa mencatat penerimaan", /Terbit/i.test(await g.locator("main").innerText()) && (await g.getByRole("link", { name: /penerimaan|Catat barang datang|Terima/i }).count()) > 0);
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(String(e).slice(0, 500)); console.log(hasil.join("\n")); process.exit(1); });
