import { chromium } from "@playwright/test";
import { Client } from "pg";
import { masuk, dbUji, UJI_URL } from "../e2e/bantu";
(async () => {
  const db = new Client(dbUji("ktu_owner"));
  await db.connect();
  const b = await chromium.launch();
  for (const [login, hp] of [["admin.demo", false], ["manajemen.demo", true]] as const) {
    const p = await (await b.newContext({ baseURL: UJI_URL, viewport: hp ? { width: 390, height: 844 } : { width: 1366, height: 800 }, isMobile: hp })).newPage();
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
