import Link from "next/link";
import { cx } from "./ui";

/** Membuat href daftar dengan saringan lain dipertahankan (mis. kata cari), tanpa nilai kosong. */
export function hrefDaftar(dasar: string, param: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(param)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${dasar}?${s}` : dasar;
}

/**
 * Chip status dengan jumlah (pola chip Noisecore: rounded-full, aktif = bg-primary).
 * Angka berasal dari layanan ringkas* yang memakai cakupan akses yang sama dengan daftarnya.
 * Status tanpa dokumen tetap ditampilkan (angka 0) agar pengguna tahu saringannya ada.
 */
export function TabStatus({ dasar, aktif, opsi, jumlah, lain = {}, label = "Saring status" }: {
  dasar: string; aktif?: string; opsi: [string, string][]; jumlah?: Record<string, number>;
  lain?: Record<string, string | undefined>; label?: string;
}) {
  const total = jumlah ? Object.values(jumlah).reduce((a, b) => a + b, 0) : undefined;
  const semua: [string, string][] = [["", "Semua"], ...opsi];
  return (
    <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label={label}>
      {semua.map(([v, l]) => {
        const on = (aktif ?? "") === v;
        const n = v ? jumlah?.[v] ?? (jumlah ? 0 : undefined) : total;
        return (
          <Link key={v} href={hrefDaftar(dasar, { ...lain, status: v || undefined })} aria-current={on ? "page" : undefined}
            className={cx("inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors",
              on ? "bg-primary text-white" : "bg-white text-gray-700 shadow-sm ring-1 ring-gray-200 hover:bg-gray-100")}>
            {l}
            {n !== undefined && (
              <span className={cx("angka rounded-full px-2 py-0.5 text-xs", on ? "bg-white/15 text-white" : "bg-gray-100 text-gray-600")}>{n}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Bilah angka ringkas di atas daftar: beberapa nilai kecil berdampingan, bukan kartu besar. */
export function BilahAngka({ item }: { item: { label: string; nilai: React.ReactNode; catatan?: string; nada?: "netral" | "peringatan" | "baik" }[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {item.map((i) => (
        <div key={i.label} className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-gray-100">
          <dt className="text-xs text-gray-500">{i.label}</dt>
          <dd className={cx("angka mt-0.5 text-2xl font-bold", i.nada === "peringatan" ? "text-amber-700" : i.nada === "baik" ? "text-emerald-700" : "text-primary")}>{i.nilai}</dd>
          {i.catatan && <dd className="mt-0.5 truncate text-xs text-gray-500">{i.catatan}</dd>}
        </div>
      ))}
    </dl>
  );
}
