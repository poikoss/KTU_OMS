import Link from "next/link";
import type { ReactNode } from "react";
import { cx, kelasTombol } from "./ui";
import { AreaTeks, FormAksi, TombolKirim, type StatusAksi } from "./form";

/** Navigasi halaman (GET, tanpa JavaScript). Mempertahankan saringan yang sedang dipakai. */
export function Paginasi({ total, hal, perHalaman, dasar, sp }: { total: number; hal: number; perHalaman: number; dasar: string; sp: Record<string, string | undefined> }) {
  const jumlahHal = Math.max(1, Math.ceil(total / perHalaman));
  if (total === 0) return null;
  const ke = (n: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "hal" && k !== "pesan" && k !== "baru") as [string, string][]);
    if (n > 1) q.set("hal", String(n));
    const s = q.toString();
    return s ? `${dasar}?${s}` : dasar;
  };
  const dari = (hal - 1) * perHalaman + 1, sampai = Math.min(total, hal * perHalaman);
  return (
    <nav aria-label="Halaman" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
      <span>{dari > total ? `Tidak ada data di halaman ${hal}` : `Menampilkan ${dari}–${sampai} dari ${total}`}</span>
      {jumlahHal > 1 && (
        <div className="flex items-center gap-2">
          {hal > 1 ? <Link href={ke(hal - 1)} className={kelasTombol("garis")} rel="prev"><i className="ri-arrow-left-s-line" aria-hidden />Sebelumnya</Link> : null}
          <span className="px-2">Hal. {hal} / {jumlahHal}</span>
          {hal < jumlahHal ? <Link href={ke(hal + 1)} className={kelasTombol("garis")} rel="next">Berikutnya<i className="ri-arrow-right-s-line" aria-hidden /></Link> : null}
        </div>
      )}
    </nav>
  );
}

/** Formulir nonaktifkan/aktifkan dengan alasan wajib (tercatat di jejak audit). Data induk tidak pernah dihapus. */
export function FormStatusAktif({ id, aktif, aksi, label, catatan }: { id: string; aktif: boolean; aksi: (s: StatusAksi, fd: FormData) => Promise<StatusAksi>; label: string; catatan?: ReactNode }) {
  return (
    <FormAksi aksi={aksi} konfirmasi={aktif ? `Nonaktifkan ${label}? Data ini tidak bisa dipilih lagi di transaksi baru.` : undefined}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="aktif" value={aktif ? "0" : "1"} />
      <p className="text-sm text-gray-600">
        {aktif ? `Menonaktifkan ${label} menyembunyikannya dari pilihan di transaksi baru. Riwayat transaksi lama tidak berubah.` : `${label[0].toUpperCase() + label.slice(1)} ini nonaktif. Aktifkan lagi agar bisa dipilih di transaksi baru.`}
      </p>
      {catatan}
      <AreaTeks label="Alasan" name="alasan" wajib rows={2} maxLength={300} />
      <TombolKirim gaya={aktif ? "bahaya" : "garis"}>{aktif ? "Nonaktifkan" : "Aktifkan kembali"}</TombolKirim>
    </FormAksi>
  );
}

/** Jumlah pemakaian di transaksi: menjelaskan kenapa data induk tidak dihapus. */
export function DaftarPemakaian({ data }: { data: [string, number][] }) {
  return (
    <ul className="-my-2 divide-y divide-gray-100">
      {data.map(([l, n]) => (
        <li key={l} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-gray-600">{l}</span><span className={cx("angka font-semibold", n ? "text-primary" : "text-gray-400")}>{n}</span></li>
      ))}
    </ul>
  );
}

/** Pesan setelah redirect dari aksi simpan (?pesan=dibuat|disimpan). */
export function PesanSimpan({ pesan }: { pesan?: string }) {
  if (pesan !== "dibuat" && pesan !== "disimpan") return null;
  return <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status"><i className="ri-checkbox-circle-line mr-2" aria-hidden />{pesan === "dibuat" ? "Data baru tersimpan." : "Perubahan disimpan."}</div>;
}
