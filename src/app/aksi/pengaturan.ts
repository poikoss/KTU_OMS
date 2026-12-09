"use server";
import { revalidatePath } from "next/cache";
import { lakukanForm, teks } from "@/lib/halaman";
import { ubahPengaturan } from "@/lib/services/pengaturan";
import type { StatusAksi } from "@/components/form";

export async function aksiUbahPengaturan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => ubahPengaturan(k, teks(fd, "kunci") ?? "", {
    pilihan: teks(fd, "pilihan") ?? "", angka: teks(fd, `angka_${teks(fd, "pilihan") ?? ""}`), rujukanKeputusan: teks(fd, "rujukan") ?? "", alasan: teks(fd, "alasan") ?? "",
    versi: teks(fd, "versi") ?? "", yakin: fd.get("yakin") === "1",
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/pengaturan");
  return { ok: "Pengaturan disimpan dan langsung berlaku untuk transaksi berikutnya." };
}
