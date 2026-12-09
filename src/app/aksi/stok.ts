"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { lakukanForm, teks, uraiBaris } from "@/lib/halaman";
import { ajukanPembalikan, ajukanPenyesuaian, catatMutasiManual, putusKoreksi } from "@/lib/services/stok";
import type { StatusAksi } from "@/components/form";

function barisQty(fd: FormData) {
  return uraiBaris(fd.get("baris")).map((r) => ({ barangId: String(r.barangId ?? ""), qty: Number(r.qty), keterangan: r.keterangan ? String(r.keterangan) : undefined }));
}

export async function aksiMutasi(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const jenis = fd.get("jenis") === "KELUAR" ? "KELUAR" : "MASUK";
  const r = await lakukanForm(fd, (k) => catatMutasiManual(k, {
    jenis, gudangId: teks(fd, "gudangId") ?? "", tanggal: teks(fd, "tanggal") ?? "",
    pihak: teks(fd, "pihak"), noDokumen: teks(fd, "noDokumen"), keterangan: teks(fd, "keterangan"),
    baris: barisQty(fd),
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/stok");
  redirect(`/stok/riwayat?nomor=${encodeURIComponent(r.nilai)}&baru=1`);
}

export async function aksiAjukanKoreksi(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => ajukanPenyesuaian(k, {
    gudangId: teks(fd, "gudangId") ?? "", tanggal: teks(fd, "tanggal") ?? "", alasan: teks(fd, "alasan") ?? "", baris: barisQty(fd),
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/stok/koreksi/${r.nilai}`);
}

export async function aksiAjukanPembalikan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => ajukanPembalikan(k, teks(fd, "mutasiId") ?? "", teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  redirect(`/stok/koreksi/${r.nilai}`);
}

export async function aksiPutusKoreksi(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const keputusan = fd.get("keputusan") === "TOLAK" ? "TOLAK" : "SETUJUI";
  const r = await lakukanForm(fd, (k) => putusKoreksi(k, id, keputusan, teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/stok/koreksi/${id}`);
  return { ok: keputusan === "SETUJUI" ? "Koreksi disetujui. Stok sudah diperbarui." : "Koreksi ditolak. Stok tidak berubah." };
}
