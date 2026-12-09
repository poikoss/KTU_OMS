import { chromium, type Page } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
const meluber = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const setelanAwal = (await db.query("SELECT nilai, status FROM pengaturan WHERE kunci = 'koreksi_ritase_periode'")).rows[0];
  const b = await chromium.launch();
  const halaman = async (login: string, hp: boolean) => {
    const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage();
    p.on("dialog", (d) => d.accept());
    await masuk(p, login);
    return p;
  };
  const ad = await halaman("admin.demo", false);
  // 1) Admin membuat periode satu hari di tanggal lampau yang belum dipakai
  let kode = "", tgl = "";
  for (let i = 0; i < 20 && !kode; i++) {
    const t = new Date(Date.UTC(2001 + Math.floor(Math.random() * 19), Math.floor(Math.random() * 12), 1 + Math.floor(Math.random() * 28))).toISOString().slice(0, 10);
    if ((await db.query("SELECT 1 FROM insentif_periode WHERE $1::date BETWEEN mulai AND selesai", [t])).rowCount) continue;
    tgl = t; kode = `UJI-P-${t.replaceAll("-", "")}`;
  }
  await ad.goto("/insentif");
  const kp = ad.locator("#periode");
  await kp.locator("summary", { hasText: "Buat periode" }).click();
  await kp.getByLabel("Kode periode").fill(kode);
  await kp.getByLabel("Mulai").fill(tgl);
  await kp.getByLabel("Selesai").fill(tgl);
  await kp.getByRole("button", { name: "Simpan periode" }).click();
  await ad.waitForSelector("text=Periode dibuat");
  const pid = (await db.query("SELECT id FROM insentif_periode WHERE kode = $1", [kode])).rows[0].id;
  // tumpang tindih ditolak dengan pesan jelas (tunggu formulir selesai dikosongkan setelah berhasil)
  await ad.waitForFunction(() => (document.querySelector('#periode input[name="kode"]') as HTMLInputElement | null)?.value === "");
  await ad.waitForTimeout(500);
  await kp.getByLabel("Kode periode").fill(kode + "B");
  await kp.getByLabel("Mulai").fill(tgl);
  await kp.getByLabel("Selesai").fill(tgl);
  await kp.getByRole("button", { name: "Simpan periode" }).click();
  cek("periode tumpang tindih ditolak", await ad.waitForSelector(`text=/tumpang tindih dengan periode ${kode}/`).then(() => true, () => false));

  // 2) Timekeeper (HP) mencatat ritase bertanggal di periode itu lalu mengajukan pembatalan
  const tk = await halaman("timekeeper.demo", true);
  await tk.goto("/insentif/ritase/baru");
  const unit = `UJI-PER-${Date.now() % 1e6}`;
  await tk.getByLabel("Tanggal").fill(tgl);
  const drv = tk.getByLabel("Driver");
  await drv.selectOption((await drv.locator("option").nth(1).getAttribute("value"))!);
  await tk.getByLabel("Unit").fill(unit);
  await tk.getByLabel("Jumlah rit").fill("2");
  await tk.getByRole("button", { name: /Simpan ritase/ }).click();
  await tk.waitForSelector("text=Ritase tercatat");
  const rid = (await db.query("SELECT id FROM ritase WHERE unit = $1", [unit])).rows[0].id;
  await tk.goto(`/insentif/ritase/${rid}`);
  cek("HP: detail ritase menautkan periode", await tk.getByRole("link", { name: kode }).isVisible());
  await tk.locator("summary", { hasText: "Batalkan ritase" }).click();
  await tk.getByLabel("Alasan pembatalan").fill("Uji periode (sintetis)");
  await tk.getByRole("button", { name: "Ajukan pembatalan" }).click();
  await tk.waitForURL(/pesan=diajukan/);

  // 3) Admin mengajukan penutupan dari halaman periode
  await ad.goto("/insentif");
  await ad.getByRole("link", { name: kode }).click();
  await ad.waitForURL(new RegExp(`/insentif/periode/${pid}`));
  cek("Admin: halaman periode menyebut 1 koreksi menunggu", await ad.getByText("1 pengajuan").isVisible());
  cek("Admin: dampak penutupan = belum dikaitkan (Q-INC)", await ad.getByText(/Kaitan ritase dengan periode tertutup belum ditetapkan/).isVisible());
  await ad.getByLabel("Alasan penutupan").fill("Uji penutupan (sintetis)");
  await ad.getByRole("button", { name: "Ajukan penutupan" }).click();
  await ad.waitForURL(/pesan=diajukan/);
  cek("Admin: tidak bisa memutus penutupan sendiri", await ad.getByText(/tidak bisa menyetujui atau menolak dokumen yang Anda buat sendiri/).isVisible());

  // 4) Manajemen (HP): dari Persetujuan; setujui ditolak selama ada koreksi menunggu
  const mg = await halaman("manajemen.demo", true);
  await mg.goto("/persetujuan");
  await mg.getByText(`Penutupan periode insentif · ${kode}`).first().click();
  await mg.waitForURL(new RegExp(`/insentif/periode/${pid}`));
  cek("Manajemen (HP): antrean menautkan ke halaman periode", true);
  await mg.getByRole("button", { name: "Setujui" }).click();
  cek("Manajemen: setujui ditolak karena koreksi menunggu", await mg.waitForSelector('[role="alert"]:has-text("Masih ada 1 koreksi ritase")').then(() => true, () => false));
  await mg.getByRole("link", { name: /^KR-/ }).first().click();
  await mg.waitForURL(new RegExp(`/insentif/ritase/${rid}`));
  await mg.getByLabel("Catatan keputusan").fill("Uji: ritase benar");
  await mg.getByRole("button", { name: "Tolak" }).click();
  await mg.waitForURL(/pesan=diputus/);
  await mg.goto(`/insentif/periode/${pid}`);
  await mg.getByRole("button", { name: "Setujui" }).click();
  await mg.waitForURL(/pesan=diputus/);
  cek("Manajemen: periode berstatus Ditutup", await mg.getByText("Ditutup", { exact: true }).first().isVisible());
  cek("Manajemen (HP): halaman periode tanpa meluber", (await meluber(mg)) <= 1, `${await meluber(mg)}px`);
  cek("DB: periode DITUTUP oleh manajemen.demo", (await db.query(
    "SELECT 1 FROM insentif_periode p JOIN pengguna u ON u.id = p.ditutup_oleh WHERE p.id = $1 AND p.status = 'DITUTUP' AND u.login_id = 'manajemen.demo'", [pid])).rowCount === 1);

  // 5) Pengaturan masih 'tidak dikaitkan': ritase di periode tertutup tetap bisa diajukan koreksi
  await tk.goto(`/insentif/ritase/${rid}`);
  cek("HP: ritase di periode tertutup tetap bisa dikoreksi (belum dikaitkan)", await tk.locator("summary", { hasText: "Batalkan ritase" }).isVisible());
  cek("HP: detail ritase tanpa meluber", (await meluber(tk)) <= 1);
  await ad.goto("/admin/pengaturan");
  cek("Admin: kartu pengaturan kaitan periode tampil", (await ad.locator("#koreksi_ritase_periode").innerText()).includes("Tidak dikaitkan"));
  const setelanAkhir = (await db.query("SELECT nilai, status FROM pengaturan WHERE kunci = 'koreksi_ritase_periode'")).rows[0];
  cek("pengaturan kaitan di DB tidak berubah", JSON.stringify(setelanAwal) === JSON.stringify(setelanAkhir), JSON.stringify(setelanAkhir));
  await b.close(); await db.end();
  console.log(`periode ${kode}\n` + hasil.join("\n"));
})().catch((e) => { console.error(e); console.log(hasil.join("\n")); process.exit(1); });
