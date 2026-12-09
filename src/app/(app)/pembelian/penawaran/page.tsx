import { muat } from "@/lib/halaman";
import { daftarPenawaran } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { rupiah, tanggal } from "@/lib/format";
import { Daftar, Info, JudulHalaman, Kosong, TombolLink } from "@/components/ui";

export const metadata = { title: "Penawaran Vendor" };
export default async function Penawaran({ searchParams }: { searchParams: Promise<{ baru?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("po.lihat", (k) => daftarPenawaran(k));
  const harga = punya(u, "harga.lihat");
  return (
    <>
      <JudulHalaman judul="Penawaran Vendor" sub="Harga yang ditawarkan vendor (lapis 1). Bukan harga pesanan dan bukan harga beli akhir."
        aksi={punya(u, "po.buat") && <TombolLink href="/pembelian/penawaran/baru" ikon="ri-add-line">Catat penawaran</TombolLink>} />
      {sp.baru && <div className="mb-4"><Info nada="baik">Penawaran tersimpan.</Info></div>}
      <Daftar baris={d} kunci={(r) => r.id}
        kolom={[
          { judul: "Nomor", isi: (r) => <>{r.nomor}{r.nomor_vendor && <span className="block text-xs text-gray-500">No. vendor: {r.nomor_vendor}</span>}</> },
          { judul: "Vendor", isi: (r) => r.vendor },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Berlaku sampai", isi: (r) => tanggal(r.berlaku_sampai) },
          ...(harga ? [{ judul: "Nilai baris", kanan: true, isi: (r: Record<string, string>) => rupiah(r.jumlah_baris_nilai) }] : []),
        ]} kosong={<Kosong judul="Belum ada penawaran" ikon="ri-price-tag-3-line" />} />
    </>
  );
}
