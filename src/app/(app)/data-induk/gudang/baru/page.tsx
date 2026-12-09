import { muat } from "@/lib/halaman";
import { pilihan } from "@/lib/services/master";
import { JudulHalaman, Kartu } from "@/components/ui";
import { FormGudang } from "../form-gudang";

export const metadata = { title: "Tambah gudang" };
export default async function GudangBaru({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const sp = await searchParams;
  const { d } = await muat("master.kelola", (k) => pilihan(k));
  return (
    <>
      <JudulHalaman judul="Tambah gudang" kembali={{ href: "/data-induk/gudang", label: "Gudang" }} />
      <Kartu className="max-w-xl"><FormGudang site={d.site} siteAwal={sp.site} /></Kartu>
    </>
  );
}
