import type { ReactNode } from "react";
import { kelasTombol } from "./ui";

/** Bilah penyaring (GET) — bekerja tanpa JavaScript, cocok untuk HP. */
export function Saring({ children, aksi }: { children: ReactNode; aksi?: string }) {
  return (
    <form method="get" action={aksi} className="mb-6 flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-md sm:flex-row sm:flex-wrap sm:items-end">
      {children}
      <button className={kelasTombol("utama")}><i className="ri-filter-3-line" aria-hidden /> Terapkan</button>
    </form>
  );
}

// INPUT Noisecore (js/app.js) dan kolom cari #searchInput (index.html).
const k = "block w-full min-h-11 rounded-button border border-gray-300 bg-white px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20";
const judul = "mb-1 block text-sm font-medium text-primary";
const PANAH = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%236b7280'%3E%3Cpath d='M12 15l-5-5h10z'/%3E%3C/svg%3E\")";

export function SaringTeks({ name, label, nilai, placeholder }: { name: string; label: string; nilai?: string; placeholder?: string }) {
  return (
    <label className="min-w-0 flex-1 sm:min-w-56"><span className={judul}>{label}</span>
      <span className="relative block">
        <i className="ri-search-line pointer-events-none absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center text-gray-400" aria-hidden />
        <input type="search" name={name} defaultValue={nilai} placeholder={placeholder}
          className="block min-h-11 w-full rounded-full bg-gray-100 py-2 pl-10 pr-4 text-sm placeholder:text-gray-400 transition-all focus:outline-none focus:ring-2 focus:ring-primary/20" />
      </span>
    </label>
  );
}
export function SaringPilih({ name, label, nilai, opsi, semua = "Semua" }: { name: string; label: string; nilai?: string; opsi: { nilai: string; label: string }[]; semua?: string }) {
  return (
    <label className="min-w-0 sm:w-56"><span className={judul}>{label}</span>
      <select name={name} defaultValue={nilai ?? ""} className={`${k} appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9`} style={{ backgroundImage: PANAH }}><option value="">{semua}</option>{opsi.map((o) => <option key={o.nilai} value={o.nilai}>{o.label}</option>)}</select></label>
  );
}
export function SaringTanggal({ name, label, nilai }: { name: string; label: string; nilai?: string }) {
  return <label className="sm:w-44"><span className={judul}>{label}</span><input type="date" name={name} defaultValue={nilai} className={k} /></label>;
}
