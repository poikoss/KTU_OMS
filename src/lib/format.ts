const rpFmt = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const qtyFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
export const rupiah = (n: number | string | null | undefined) => (n === null || n === undefined ? "—" : rpFmt.format(Number(n)));
export const angka = (n: number | string | null | undefined) => (n === null || n === undefined ? "—" : qtyFmt.format(Number(n)));
export function tanggal(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00" : d) : d;
  return x.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
}
export function waktu(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
}
export function hariIni(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}
