import Link from "next/link";
import { wajibMasuk } from "@/lib/auth";
import { punya } from "@/lib/izin";
import { JENIS_LAPORAN, laporanTersedia } from "@/lib/services/laporan";
import { JudulHalaman, Kosong } from "@/components/ui";

export const metadata = { title: "Laporan" };
export default async function Laporan() {
  const u = await wajibMasuk("laporan.lihat");
  const ada = laporanTersedia(u);
  return (
    <>
      <JudulHalaman judul="Laporan" sub={`Dihitung langsung dari data transaksi dan disaring sesuai akses Anda.${punya(u, "ekspor") ? " Setiap laporan bisa diekspor ke CSV." : ""}`} />
      {ada.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ada.map((j) => (
            <li key={j}>
              <Link href={`/laporan/${j}`} className="group flex h-full flex-col rounded-2xl bg-white p-6 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-xl">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-xl text-primary transition-colors group-hover:text-ktu-red"><i className={JENIS_LAPORAN[j].ikon} aria-hidden /></span>
                <span className="text-lg font-semibold text-primary">{JENIS_LAPORAN[j].judul}</span>
                <span className="mt-2 text-sm text-gray-600">{JENIS_LAPORAN[j].ket}</span>
                <span className="mt-auto pt-4 text-sm font-medium text-gray-500 group-hover:text-primary">Buka laporan →</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <Kosong judul="Belum ada laporan untuk akses Anda" teks="Laporan mengikuti modul yang boleh Anda lihat." ikon="ri-bar-chart-box-line" />}
    </>
  );
}
