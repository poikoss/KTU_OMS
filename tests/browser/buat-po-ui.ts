// Menyiapkan PO sintetis berstatus DIAJUKAN lewat formulir (sebagai Purchasing) untuk putus-po-ui.ts.
// Mengubah data dev: menambah satu PO contoh (keterangan "UJI-PUTUS-PO"). Mencetak PO_ID.
import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 1366, height: 900 } })).newPage();
  await masuk(p, "beli.demo");
  await p.goto("/pembelian/po/baru");
  const pilih1 = async (sel: string) => { const s = p.locator(sel).first(); await s.selectOption((await s.locator("option").nth(1).getAttribute("value"))!); };
  await pilih1("select[name=vendorId]");
  await pilih1("select[name=siteTujuanId]");
  await pilih1('select[aria-label="Pilih barang 1"]');
  await p.getByLabel("Jumlah", { exact: true }).first().fill("2");
  await p.getByLabel("Harga satuan (Rp)").first().fill("1000");
  await p.getByRole("button", { name: "Ajukan PO untuk persetujuan" }).click();
  await p.waitForURL(/\/pembelian\/po\/[0-9a-f-]{36}/, { timeout: 30000 });
  const id = p.url().match(/po\/([0-9a-f-]{36})/)![1];
  console.log(`PO_ID=${id}`);
  await b.close();
})().catch((e) => { console.error(String(e).slice(0, 600)); process.exit(1); });
