import { wajibMasuk } from "@/lib/auth";
import { JudulHalaman, Kartu } from "@/components/ui";
import { FormSite } from "../form-site";

export const metadata = { title: "Tambah site" };
export default async function SiteBaru() {
  await wajibMasuk("master.kelola");
  return (
    <>
      <JudulHalaman judul="Tambah site" kembali={{ href: "/data-induk/site", label: "Site" }} />
      <Kartu className="max-w-xl"><FormSite /></Kartu>
    </>
  );
}
