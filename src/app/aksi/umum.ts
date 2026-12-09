"use server";
import { revalidatePath } from "next/cache";
import { lakukanForm, teks } from "@/lib/halaman";
import { ubahArahan } from "@/lib/services/pengaturan";
import type { StatusAksi } from "@/components/form";

export async function aksiUbahArahan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => ubahArahan(k, teks(fd, "teks") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/");
  return { ok: "Arahan disimpan." };
}
