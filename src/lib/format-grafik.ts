// Format angka untuk Dashboard Laporan (grafik, KPI, tabel). Modul netral: dipakai server component & komponen klien.
export type Format = "angka" | "rupiah" | "jam" | "hari" | "persen";
const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const nfRingkas = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
const rp = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

/** null/undefined = data tidak tersedia → "—" (bukan 0). `ringkas` untuk label sumbu (12 rb, 1,2 jt). */
export function formatNilai(v: number | null | undefined, f: Format, ringkas = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (f === "rupiah") return ringkas ? `Rp ${nfRingkas.format(v)}` : rp.format(v);
  if (f === "jam") return `${nf.format(v)} jam`;
  if (f === "hari") return `${nf.format(v)} hari`;
  if (f === "persen") return `${nf.format(v)}%`;
  return ringkas && Math.abs(v) >= 10_000 ? nfRingkas.format(v) : nf.format(v);
}
