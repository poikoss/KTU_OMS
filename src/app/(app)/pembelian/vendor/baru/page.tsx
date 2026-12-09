import { redirect } from "next/navigation";
import { wajibMasuk } from "@/lib/auth";
import { punya } from "@/lib/izin";
import { JudulHalaman, Kartu } from "@/components/ui";
import { FormVendor } from "../form-vendor";

export const metadata = { title: "Tambah vendor" };
export default async function VendorBaru() {
  const u = await wajibMasuk("vendor.lihat");
  if (!punya(u, "po.buat") && !punya(u, "master.kelola")) redirect("/tidak-diizinkan");
  return (
    <>
      <JudulHalaman judul="Tambah vendor" sub="Kode vendor dibuat otomatis." kembali={{ href: "/pembelian/vendor", label: "Vendor" }} />
      <Kartu className="max-w-2xl"><FormVendor /></Kartu>
    </>
  );
}
