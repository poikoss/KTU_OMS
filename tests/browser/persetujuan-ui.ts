// Saringan & pencarian antrean Persetujuan (regresi: chip jenis menautkan ?status=, halaman dulu membaca ?jenis= → saringan tak berfungsi).
// Hanya GET. Butuh minimal satu dokumen yang bisa diputus Manajemen demo; bila tidak ada → TIDAK DIUJI (kode 2).
import { chromium } from "@playwright/test";
import { masuk } from "../e2e/bantu";
const hasil: string[] = [];
const cek = (n: string, ok: boolean, info = "") => hasil.push(`${ok ? "LULUS" : "GAGAL"} ${n} ${info}`);
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ baseURL: "http://127.0.0.1:3000" })).newPage();
  await masuk(p, "manajemen.demo");
  await p.goto("/persetujuan");
  const bagian = p.locator("section", { has: p.locator("#judul-anda") });
  const item = bagian.locator("li a").first();
  if (!(await item.count())) { console.log("TIDAK DIUJI tidak ada dokumen yang menunggu keputusan manajemen.demo"); await b.close(); process.exit(2); }
  const jenisLabel = (await item.locator("p").first().innerText()).trim();
  const nomor = (await item.locator("p").nth(2).innerText()).split("·")[0].trim();
  const kodeJenis: Record<string, string> = { "PERMINTAAN BARANG": "PR", "PURCHASE ORDER & REVISI PO": "PO", "KOREKSI STOK (PENYESUAIAN/PEMBALIKAN)": "KOREKSI_STOK", "RETUR KE VENDOR": "RETUR", "FAKTUR VENDOR": "FAKTUR", "NOTA KREDIT/DEBIT": "NOTA", "VERSI ATURAN (TARIF, DLL.)": "ATURAN", "KOREKSI RITASE": "KOREKSI_RITASE", "PENUTUPAN PERIODE INSENTIF": "TUTUP_PERIODE" };
  const kode = kodeJenis[jenisLabel.toUpperCase()];
  cek("jenis dokumen pertama dikenali", !!kode, jenisLabel);
  const ada = async (url: string) => { await p.goto(url); return (await bagian.locator("li a").filter({ hasText: nomor }).count()) > 0; };
  const kodeLain = kode === "PR" ? "PO" : "PR";
  cek(`?status=${kode}: dokumen ${nomor} tampil`, await ada(`/persetujuan?status=${kode}`));
  cek(`?status=${kodeLain}: dokumen ${nomor} tidak tampil (saringan bekerja)`, !(await ada(`/persetujuan?status=${kodeLain}`)));
  cek(`?q=${nomor}: ditemukan`, await ada(`/persetujuan?q=${encodeURIComponent(nomor)}`));
  cek("?q=tidak-ada-zzz: tidak ditemukan + pesan kosong", !(await ada("/persetujuan?q=tidak-ada-zzz")) && (await p.getByText("Tidak ada yang cocok dengan pencarian").count()) > 0);
  await b.close();
  console.log(hasil.join("\n"));
  process.exit(hasil.some((h) => h.startsWith("GAGAL")) ? 1 : 0);
})().catch((e) => { console.error(String(e).slice(0, 400)); console.log(hasil.join("\n")); process.exit(1); });
