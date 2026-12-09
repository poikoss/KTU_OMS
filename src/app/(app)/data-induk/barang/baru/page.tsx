import { muat } from "@/lib/halaman";
import { pilihan } from "@/lib/services/master";
import { JudulHalaman, Kartu } from "@/components/ui";
import { FormBarang } from "../form-barang";

export const metadata = { title: "Tambah barang" };
export default async function BarangBaru() {
  const { d } = await muat("master.kelola", (k) => pilihan(k));
  return (
    <>
      <JudulHalaman judul="Tambah barang" sub="Kode barang dibuat otomatis dan tidak bisa diubah." kembali={{ href: "/data-induk/barang", label: "Barang" }} />
      <Kartu className="max-w-3xl"><FormBarang satuan={d.satuan} kategori={d.kategori} /></Kartu>
    </>
  );
}
