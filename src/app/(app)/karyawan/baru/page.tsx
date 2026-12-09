import { muat } from "@/lib/halaman";
import { pilihan } from "@/lib/services/master";
import { JudulHalaman, Kartu } from "@/components/ui";
import { FormKaryawan } from "../form-karyawan";

export const metadata = { title: "Tambah Karyawan" };
export default async function Baru() {
  const { d } = await muat("karyawan.kelola", (k) => pilihan(k));
  return <><JudulHalaman judul="Tambah Karyawan" kembali={{ href: "/karyawan", label: "Karyawan" }} /><Kartu><FormKaryawan site={d.site} /></Kartu></>;
}
