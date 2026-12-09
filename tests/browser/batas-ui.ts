import { chromium, type Page } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const meluber = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const awal = (await db.query("SELECT nilai, status, diubah_pada FROM pengaturan WHERE kunci = 'batas_koreksi_ritase'")).rows[0];
  const b = await chromium.launch();
  for (const [nama, vp] of [["desktop", { width: 1366, height: 800 }], ["HP", { width: 390, height: 844 }]] as const) {
    const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: vp, isMobile: nama === "HP" })).newPage();
    p.on("dialog", (d) => d.accept());
    await masuk(p, "admin.demo");
    await p.goto("/admin/pengaturan");
    const kartu = p.locator("#batas_koreksi_ritase");
    cek(`${nama}: kartu batas koreksi tampil, berlaku 'Tanpa batas'`, (await kartu.innerText()).includes("Tanpa batas"));
    await kartu.locator("summary").click();
    await kartu.getByLabel("Jumlah hari", { exact: true }).fill("400");
    await kartu.locator('input[type=radio][value=HARI]').check();
    await kartu.getByLabel("Dasar keputusan KTU").fill("UJI-TIDAK-DISIMPAN");
    await kartu.getByLabel("Alasan perubahan").fill("Uji validasi saja, tidak disimpan");
    await kartu.locator('input[name=yakin]').check();
    // lewati validasi browser (max=366) untuk menguji validasi server
    await kartu.getByLabel("Jumlah hari", { exact: true }).evaluate((e: HTMLInputElement) => e.removeAttribute("max"));
    await kartu.getByRole("button", { name: "Simpan pengaturan" }).click();
    await p.waitForSelector('text=/bilangan bulat 0–366 hari/');
    cek(`${nama}: angka di luar batas ditolak server`, true);
    cek(`${nama}: isian tetap terisi setelah error`, (await kartu.getByLabel("Jumlah hari", { exact: true }).inputValue()) === "400");
    cek(`${nama}: tanpa meluber`, (await meluber(p)) <= 1, `${await meluber(p)}px`);
    const r = (await db.query("SELECT id FROM ritase ORDER BY dibuat_pada DESC LIMIT 1")).rows[0].id;
    await p.goto(`/insentif/ritase/${r}`);
    cek(`${nama}: detail ritase menyebut batas belum ditetapkan`, await p.getByText(/Batas waktu koreksi belum ditetapkan/).isVisible().catch(() => false)
      || await p.getByText(/sudah dibatalkan|Diganti|Dibatalkan/).first().isVisible());
  }
  const akhir = (await db.query("SELECT nilai, status, diubah_pada FROM pengaturan WHERE kunci = 'batas_koreksi_ritase'")).rows[0];
  cek("pengaturan di DB tidak berubah", JSON.stringify(awal) === JSON.stringify(akhir), JSON.stringify(akhir.nilai) + " " + akhir.status);
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
