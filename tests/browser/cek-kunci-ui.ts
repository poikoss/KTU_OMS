import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, ENV } from "../e2e/bantu";
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: "ktu_oms" });
  await db.connect();
  const b = await chromium.launch();
  for (const [login, hp] of [["admin.demo", false], ["manajemen.demo", true]] as const) {
    const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000", viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage();
    await masuk(p, login);
    await p.goto("/admin/pengaturan");
    const k = p.locator("#koreksi_ritase_periode");
    const t = await k.innerText();
    const form = await k.locator("summary").count();
    if (form) await k.locator("summary").click();
    const opsi = form ? await k.locator('input[type=radio][name=pilihan]').evaluateAll((e) => e.map((x) => (x as HTMLInputElement).value)) : [];
    console.log(login, "| berlaku Tidak dikaitkan:", t.includes("Tidak dikaitkan"), "| form ubah:", form > 0, "| opsi:", opsi.join(","));
  }
  console.log("DB:", JSON.stringify((await db.query("SELECT nilai, status FROM pengaturan WHERE kunci = 'koreksi_ritase_periode'")).rows[0]));
  await b.close(); await db.end();
})();
