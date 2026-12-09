"use server";
import { revalidatePath } from "next/cache";
import { lakukanForm, teks } from "@/lib/halaman";
import {
  buatAkun, bukaKunci, hapusPenugasan, hapusPeran, resetMfa, resetPassword, tambahPenugasan, tambahPeran, ubahAkun,
} from "@/lib/services/akun";
import type { Peran } from "@/lib/izin";
import type { StatusAksi } from "@/components/form";

const peran = (fd: FormData) => String(fd.get("peranDasar") ?? "") as Peran;
const segarkan = (id: string) => { revalidatePath("/admin/akun"); revalidatePath(`/admin/akun/${id}`); };

export async function aksiBuatAkun(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatAkun(k, { loginId: teks(fd, "loginId") ?? "", namaTampil: teks(fd, "namaTampil") ?? "", peranDasar: peran(fd), karyawanId: teks(fd, "karyawanId") }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/akun");
  return {
    ok: `Akun ${String(fd.get("loginId")).trim().toLowerCase()} dibuat.`,
    tautan: { href: `/admin/akun/${r.nilai.id}`, label: "Atur hak akses" },
    rahasia: { label: "Password sementara", nilai: r.nilai.passwordSementara },
  };
}

export async function aksiUbahAkun(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => ubahAkun(k, id, { namaTampil: teks(fd, "namaTampil") ?? "", peranDasar: peran(fd), aktif: fd.get("aktif") === "1", karyawanId: teks(fd, "karyawanId") }));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Perubahan akun disimpan." };
}

export async function aksiResetPassword(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => resetPassword(k, id, teks(fd, "verifikasi") ?? ""));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Password direset. Semua sesi akun ini sudah dikeluarkan.", rahasia: { label: "Password sementara baru", nilai: r.nilai } };
}

export async function aksiResetMfa(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => resetMfa(k, id, teks(fd, "verifikasi") ?? ""));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Verifikasi 2 langkah direset. Pemilik akun akan diminta memasangnya lagi saat masuk." };
}

export async function aksiBukaKunci(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => bukaKunci(k, id, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Kunci akun dibuka." };
}

export async function aksiTambahPeran(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const lokasi = teks(fd, "lokasi") ?? "";            // "", "site:<id>", "gudang:<id>"
  const [jenis, lokId] = lokasi.split(":");
  const r = await lakukanForm(fd, (k) => tambahPeran(k, id, teks(fd, "peranKode") ?? "", { siteId: jenis === "site" ? lokId : null, gudangId: jenis === "gudang" ? lokId : null }));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Peran ditambahkan." };
}

export async function aksiHapusPeran(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => hapusPeran(k, teks(fd, "barisId") ?? ""));
  if (!r.ok) return { error: r.error };
  segarkan(teks(fd, "id") ?? "");
  return { ok: "Peran dicabut." };
}

export async function aksiTambahPenugasan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => tambahPenugasan(k, id, teks(fd, "jenis") ?? "", teks(fd, "siteId")));
  if (!r.ok) return { error: r.error };
  segarkan(id);
  return { ok: "Kewenangan persetujuan ditambahkan." };
}

export async function aksiHapusPenugasan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => hapusPenugasan(k, teks(fd, "barisId") ?? ""));
  if (!r.ok) return { error: r.error };
  segarkan(teks(fd, "id") ?? "");
  return { ok: "Kewenangan persetujuan dicabut." };
}
