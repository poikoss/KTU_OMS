import { muat } from "@/lib/halaman";
import { nomorHal, PER_DAFTAR, totalDari, urlHalPertama } from "@/lib/paginasi";
import { redirect } from "next/navigation";
import { Paginasi } from "@/components/data-induk";
import { daftarPenawaran } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { rupiah, tanggal } from "@/lib/format";
import { Daftar, Info, JudulHalaman, Kosong, TombolLink } from "@/components/ui";
import { Saring, SaringTeks } from "@/components/saring";

export const metadata = { title: "Penawaran Vendor" };
export default async function Penawaran({ searchParams }: { searchParams: Promise<{ baru?: string; cari?: string; hal?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("po.lihat", (k) => daftarPenawaran(k, { ...sp, halaman: nomorHal(sp.hal) }));
  if (nomorHal(sp.hal) > 1 && !d.length) redirect(urlHalPertama("/pembelian/penawaran", sp));
  const harga = punya(u, "harga.lihat");
  return (
    <>
      <JudulHalaman judul="Penawaran Vendor" sub="Harga yang ditawarkan vendor (lapis 1). Bukan harga pesanan dan bukan harga beli akhir."
        aksi={punya(u, "po.buat") && <TombolLink href="/pembelian/penawaran/baru" ikon="ri-add-line">Catat penawaran</TombolLink>} />
      {sp.baru && <div className="mb-4"><Info nada="baik">Penawaran tersimpan.</Info></div>}
      <Saring>
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder={harga ? "Nomor, nomor vendor, atau vendor" : "Nomor penawaran"} />
      </Saring>
      <Daftar baris={d} kunci={(r) => r.id}
        kolom={[
          { judul: "Nomor", isi: (r) => <>{r.nomor}{r.nomor_vendor && <span className="block text-xs text-gray-500">No. vendor: {r.nomor_vendor}</span>}</> },
          ...(harga ? [{ judul: "Vendor", isi: (r: Record<string, string>) => r.vendor }] : []),
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Berlaku sampai", isi: (r) => tanggal(r.berlaku_sampai) },
          ...(harga ? [{ judul: "Nilai baris", kanan: true, isi: (r: Record<string, string>) => rupiah(r.jumlah_baris_nilai) }] : []),
        ]} kosong={<Kosong judul={sp.cari ? "Tidak ada penawaran yang cocok" : "Belum ada penawaran"} ikon="ri-price-tag-3-line" />} />
      <Paginasi total={totalDari(d)} hal={nomorHal(sp.hal)} perHalaman={PER_DAFTAR} dasar="/pembelian/penawaran" sp={sp} />
    </>
  );
}
