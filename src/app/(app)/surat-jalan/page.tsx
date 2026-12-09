import { muat } from "@/lib/halaman";
import { daftarSJ } from "@/lib/services/distribusi";
import { punya } from "@/lib/izin";
import { angka, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink, cx } from "@/components/ui";
import Link from "next/link";

export const metadata = { title: "Surat Jalan" };
const TAB = [["", "Semua"], ["DRAF", "Draf"], ["DIKIRIM", "Dalam perjalanan"], ["DITERIMA", "Diterima"], ["DIBATALKAN", "Dibatalkan"]];

export default async function DaftarSuratJalan({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("sj.lihat", (k) => daftarSJ(k, sp));
  return (
    <>
      <JudulHalaman judul="Surat Jalan" sub="Pengiriman barang dari gudang ke site. Stok berkurang saat dikirim; site mengonfirmasi saat barang tiba."
        aksi={punya(u, "sj.buat") && <TombolLink href="/surat-jalan/baru" ikon="ri-add-line">Buat surat jalan</TombolLink>} />
      <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" aria-label="Saring status">
        {TAB.map(([v, l]) => (
          <Link key={v} href={v ? `/surat-jalan?status=${v}` : "/surat-jalan"}
            className={cx("whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors", (sp.status ?? "") === v ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>{l}</Link>
        ))}
      </nav>
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/surat-jalan/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Dari", isi: (r) => r.gudang_asal },
          { judul: "Ke", isi: (r) => r.site_tujuan },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Barang", kanan: true, sembunyiHp: true, isi: (r) => `${angka(r.jumlah_baris)} jenis` },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]} kosong={<Kosong judul="Tidak ada surat jalan" ikon="ri-truck-line" />} />
    </>
  );
}
