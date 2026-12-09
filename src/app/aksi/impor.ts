"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { lakukanForm, teks } from "@/lib/halaman";
import { MAKS_UKURAN } from "@/lib/impor/berkas";
import { batalkanBatch, konfirmasiImpor, unggahImpor } from "@/lib/services/impor";
import type { StatusAksi } from "@/components/form";

export async function aksiUnggahImpor(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const f = fd.get("berkas");
  if (!(f instanceof File) || !f.name || f.size === 0) return { error: "Pilih berkas .xlsx atau .csv yang akan diunggah." };
  if (f.size > MAKS_UKURAN) return { error: `Ukuran berkas melebihi ${MAKS_UKURAN / 1024 / 1024} MB.` };
  const isi = Buffer.from(await f.arrayBuffer());
  const r = await lakukanForm(fd, (k) => unggahImpor(k, { jenis: teks(fd, "jenis") ?? "", namaFile: f.name, isi }));
  if (!r.ok) return { error: r.error };
  if (!r.nilai.ok) return { error: r.nilai.pesan };
  revalidatePath("/admin/impor");
  redirect(`/admin/impor/${r.nilai.id}`);
}

export async function aksiKonfirmasiImpor(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => konfirmasiImpor(k, id, { yakin: fd.get("yakin") === "1" }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/impor"); revalidatePath(`/admin/impor/${id}`);
  redirect(`/admin/impor/${id}?tab=${r.nilai.status === "DIIMPOR" ? "berhasil" : "gagal"}`);
}

export async function aksiBatalkanImpor(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => batalkanBatch(k, id, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/impor"); revalidatePath(`/admin/impor/${id}`);
  return { ok: "Batch dibatalkan. Tidak ada data yang diimpor." };
}
