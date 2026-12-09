"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { angkaAtauNull, angkaFd, lakukanForm, teks, uraiBaris } from "@/lib/halaman";
import { batalSJ, buatSJ, kirimSJ, terimaSJ } from "@/lib/services/distribusi";
import { buatKaryawan, simpanDataPribadi, ubahKaryawan, type InputKaryawan } from "@/lib/services/karyawan";
import { ajukanAturan, ajukanKoreksiRitase, ajukanTutupPeriode, buatPeriode, catatRitase, putusAturan, putusKoreksiRitase, putusTutupPeriode } from "@/lib/services/insentif";
import type { StatusAksi } from "@/components/form";

// ------------------------------------------------------------------ surat jalan
export async function aksiBuatSJ(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatSJ(k, {
    tanggal: teks(fd, "tanggal") ?? "", gudangAsalId: teks(fd, "gudangAsalId") ?? "", siteTujuanId: teks(fd, "siteTujuanId") ?? "",
    tujuanKeterangan: teks(fd, "tujuanKeterangan"), penerimaNama: teks(fd, "penerimaNama"), kendaraan: teks(fd, "kendaraan"),
    driverKaryawanId: teks(fd, "driverKaryawanId"), driverNama: teks(fd, "driverNama"), catatan: teks(fd, "catatan"),
    baris: uraiBaris(fd.get("baris")).map((x) => ({ barangId: String(x.barangId ?? ""), qty: Number(x.qty), keterangan: x.keterangan ? String(x.keterangan) : null })),
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/surat-jalan/${r.nilai}`);
}
export async function aksiKirimSJ(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => kirimSJ(k, id));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/surat-jalan/${id}`);
  return { ok: "Barang dikirim. Stok gudang asal sudah dikurangi." };
}
export async function aksiTerimaSJ(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const baris: { barisId: string; qtyTerima: number }[] = [];
  for (const [k, v] of fd.entries()) if (k.startsWith("terima.")) baris.push({ barisId: k.slice(7), qtyTerima: Number(String(v).replace(",", ".")) });
  const r = await lakukanForm(fd, (k) => terimaSJ(k, id, { catatan: teks(fd, "catatan"), baris }));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/surat-jalan/${id}`);
  return { ok: "Penerimaan kiriman dikonfirmasi." };
}
export async function aksiBatalSJ(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => batalSJ(k, id, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/surat-jalan/${id}`);
  return { ok: "Surat jalan dibatalkan." };
}

// ------------------------------------------------------------------ karyawan
function inputKaryawan(fd: FormData): InputKaryawan {
  return {
    nomorKaryawan: teks(fd, "nomorKaryawan"), nama: teks(fd, "nama") ?? "", jabatan: teks(fd, "jabatan"), siteId: teks(fd, "siteId"),
    statusKepegawaian: teks(fd, "statusKepegawaian"), statusAktif: fd.get("statusAktif") === "NONAKTIF" ? "NONAKTIF" : "AKTIF", tanggalMasuk: teks(fd, "tanggalMasuk"),
  };
}
export async function aksiSimpanKaryawan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id");
  const r = await lakukanForm(fd, async (k) => (id ? (await ubahKaryawan(k, id, inputKaryawan(fd)), id) : buatKaryawan(k, inputKaryawan(fd))));
  if (!r.ok) return { error: r.error };
  if (id) { revalidatePath(`/karyawan/${id}`); return { ok: "Perubahan disimpan." }; }
  redirect(`/karyawan/${r.nilai}`);
}
export async function aksiSimpanPribadi(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const kolom = ["nik", "alamat", "tempat_lahir", "tanggal_lahir", "bank", "no_rekening", "no_bpjs_tk", "no_bpjs_kes"];
  const r = await lakukanForm(fd, (k) => simpanDataPribadi(k, id, Object.fromEntries(kolom.map((c) => [c, teks(fd, c)]))));
  if (!r.ok) return { error: r.error };
  redirect(`/karyawan/${id}?pesan=pribadi`);
}

// ------------------------------------------------------------------ insentif
export async function aksiCatatRitase(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => catatRitase(k, {
    tanggal: teks(fd, "tanggal") ?? "", siteId: teks(fd, "siteId") ?? "", driverKaryawanId: teks(fd, "driverKaryawanId"),
    unit: teks(fd, "unit") ?? "", jumlahRit: angkaFd(fd, "jumlahRit"), jamKerja: angkaAtauNull(fd, "jamKerja"), catatan: teks(fd, "catatan"),
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  return { ok: "Ritase tercatat.", tautan: { href: "/insentif", label: "Lihat daftar ritase" } };
}
export async function aksiBuatPeriode(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatPeriode(k, { kode: teks(fd, "kode") ?? "", mulai: teks(fd, "mulai") ?? "", selesai: teks(fd, "selesai") ?? "" }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  return { ok: "Periode dibuat." };
}
export async function aksiAjukanAturan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  let nilai: unknown;
  try { nilai = JSON.parse(teks(fd, "nilai") ?? ""); } catch { return { error: "Isi nilai aturan dalam format JSON yang benar, mis. {\"tarif_per_rit\": 0}." }; }
  const r = await lakukanForm(fd, (k) => ajukanAturan(k, {
    kodeAturan: teks(fd, "kodeAturan") ?? "", cakupan: teks(fd, "cakupan") ?? undefined, nilai,
    berlakuMulai: teks(fd, "berlakuMulai") ?? "", berlakuSampai: teks(fd, "berlakuSampai"), alasan: teks(fd, "alasan") ?? "",
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  return { ok: "Versi aturan diajukan untuk persetujuan." };
}
export async function aksiPutusAturan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusAturan(k, teks(fd, "id") ?? "", fd.get("keputusan") === "TOLAK" ? "TOLAK" : "SETUJUI", teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  return { ok: "Keputusan tersimpan." };
}

export async function aksiAjukanKoreksiRitase(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "ritaseId") ?? "";
  const jenis = fd.get("jenis") === "BATAL" ? "BATAL" : "UBAH";
  const r = await lakukanForm(fd, (k) => ajukanKoreksiRitase(k, id, {
    jenis, alasan: teks(fd, "alasan") ?? "", tanggal: teks(fd, "tanggal") ?? "", driverKaryawanId: teks(fd, "driverKaryawanId"),
    unit: teks(fd, "unit") ?? "", jumlahRit: angkaFd(fd, "jumlahRit"), jamKerja: angkaAtauNull(fd, "jamKerja"), catatan: teks(fd, "catatan"),
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  redirect(`/insentif/ritase/${id}?pesan=diajukan`);
}
export async function aksiPutusKoreksiRitase(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusKoreksiRitase(k, teks(fd, "id") ?? "", fd.get("keputusan") === "TOLAK" ? "TOLAK" : "SETUJUI", teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  redirect(`/insentif/ritase/${r.nilai}?pesan=diputus`);
}

export async function aksiAjukanTutupPeriode(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "periodeId") ?? "";
  const r = await lakukanForm(fd, (k) => ajukanTutupPeriode(k, id, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  redirect(`/insentif/periode/${id}?pesan=diajukan`);
}
export async function aksiPutusTutupPeriode(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusTutupPeriode(k, teks(fd, "id") ?? "", fd.get("keputusan") === "TOLAK" ? "TOLAK" : "SETUJUI", teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/insentif");
  redirect(`/insentif/periode/${r.nilai}?pesan=diputus`);
}
