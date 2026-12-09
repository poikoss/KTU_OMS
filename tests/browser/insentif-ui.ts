import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  await db.connect();
  const b = await chromium.launch();
  for (const [vp, uk] of [["desktop", { width: 1366, height: 800 }], ["hp", { width: 390, height: 844 }]] as const) {
    const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: uk, isMobile: vp === "hp" })).newPage();
    p.on("dialog", (d) => d.accept());
    await masuk(p, "timekeeper.demo");
    await p.goto("/insentif");
    cek(`${vp} pemberitahuan perhitungan belum aktif tampil`, await p.getByText(/Perhitungan insentif/).first().isVisible());
    cek(`${vp} tidak ada nilai rupiah`, !(await p.locator("main").innerText()).match(/Rp\s?\d/));
    await p.getByRole("link", { name: "Catat ritase" }).first().click();
    await p.waitForURL(/\/insentif\/ritase\/baru/);
    const unit = `UJI-${vp.toUpperCase()}-${Date.now() % 1e6}`;
    const drv = p.getByLabel("Driver");
    const val = (await drv.locator("option").nth(1).getAttribute("value"))!;
    await drv.selectOption(val);
    await p.getByLabel("Unit").fill(unit);
    await p.getByLabel("Jumlah rit").fill("4");
    await p.getByLabel("Catatan").fill("Catatan uji ritase");
    // galat server: kirim tanpa validasi browser dengan jumlah tidak sah → isian tetap
    await p.getByLabel("Jumlah rit").evaluate((e) => { (e as HTMLInputElement).setAttribute("step", "any"); (e as HTMLInputElement).value = "2.5"; });
    await p.getByRole("button", { name: /Simpan ritase/ }).click();
    await p.waitForSelector('[role="alert"]:has-text("bilangan bulat")', { timeout: 15000 });
    cek(`${vp} galat → isian tetap`, (await p.getByLabel("Unit").inputValue()) === unit && (await drv.inputValue()) === val && (await p.getByLabel("Catatan").inputValue()) === "Catatan uji ritase");
    await p.getByLabel("Jumlah rit").fill("4");
    await p.getByRole("button", { name: /Simpan ritase/ }).click();
    await p.waitForSelector('text=Ritase tercatat', { timeout: 15000 });
    cek(`${vp} berhasil → formulir dikosongkan`, (await p.getByLabel("Unit").inputValue()) === "");
    const n = Number((await db.query("SELECT count(*) n FROM ritase WHERE unit = $1 AND jumlah_rit = 4", [unit])).rows[0].n);
    cek(`${vp} tersimpan sekali di database`, n === 1, `n=${n}`);
    await p.getByRole("link", { name: "Lihat daftar ritase" }).click();
    await p.waitForURL(/\/insentif$/);
    cek(`${vp} tampil di daftar`, await p.getByText(unit).locator("visible=true").first().isVisible());
    const lebar = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    cek(`${vp} tanpa meluber`, lebar <= 1, `${lebar}px`);
    await p.context().close();
  }
  // saringan tanggal tidak sah tidak menyebabkan galat halaman
  const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000" })).newPage();
  await masuk(p, "timekeeper.demo");
  const r = await p.goto("/insentif?dari=xx&sampai=2020-01-01");
  cek("saringan tidak sah → pemberitahuan, bukan galat", (r?.status() ?? 0) < 400 && await p.getByText(/tidak dikenali/).isVisible());
  await b.close(); await db.end();
  console.log(hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
