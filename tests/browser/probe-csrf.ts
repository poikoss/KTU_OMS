import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const B = process.env.BASE ?? "http://127.0.0.1:3100";
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ baseURL: B });
  const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  await masuk(p, "admin.demo");
  await p.goto("/insentif");
  let tangkap: { url: string; headers: Record<string, string>; body: Buffer | null } | null = null;
  await p.route("**/*", async (route) => {
    const r = route.request();
    if (r.method() === "POST" && r.headers()["next-action"] && !tangkap) { tangkap = { url: r.url(), headers: r.headers(), body: r.postDataBuffer() }; return route.abort(); }
    return route.continue();
  });
  const kp = p.locator("#periode");
  await kp.locator("summary", { hasText: "Buat periode" }).click();
  await kp.getByLabel("Kode periode").fill("UJI-CSRF");
  await kp.getByLabel("Mulai").fill("2000-01-01");
  await kp.getByLabel("Selesai").fill("2000-01-01");
  await kp.getByRole("button", { name: "Simpan periode" }).click();
  for (let i = 0; i < 50 && !tangkap; i++) await p.waitForTimeout(100);
  if (!tangkap) { console.log("GAGAL tidak menangkap server action"); process.exit(1); }
  const t = tangkap as { url: string; headers: Record<string, string>; body: Buffer | null };
  const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const kirim = async (origin: string | null) => {
    const h: Record<string, string> = { ...t.headers, cookie };
    delete h["content-length"];
    if (origin === null) delete h.origin; else h.origin = origin;
    const r = await fetch(t.url, { method: "POST", headers: h, body: t.body ? new Uint8Array(t.body) : undefined, redirect: "manual" });
    return { status: r.status, teks: (await r.text()).slice(0, 160).replace(/\s+/g, " ") };
  };
  const asing = await kirim("https://penyerang.contoh");
  const ada = async () => Number((await (await fetch(`${B}/insentif`, { headers: { cookie } })).text()).includes("UJI-CSRF"));
  console.log(`${asing.status >= 400 ? "LULUS" : "GAGAL"} Origin asing ditolak: ${asing.status} ${asing.teks}`);
  console.log(`${(await ada()) === 0 ? "LULUS" : "GAGAL"} periode UJI-CSRF tidak tercipta`);
  await b.close();
})();
