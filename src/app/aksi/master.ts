"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { angkaAtauNull, lakukanForm, teks } from "@/lib/halaman";
import {
  aturAktifBarang, aturAktifGudang, aturAktifKategori, aturAktifSatuan, aturAktifSite, aturAktifVendor,
  simpanBarang, simpanGudang, simpanKategori, simpanSatuan, simpanSite, simpanVendor, tambahKodeLama,
} from "@/lib/services/master";
import type { Ktx } from "@/lib/services/konteks";
import type { StatusAksi } from "@/components/form";

// Satu pola untuk semua data induk: simpan baru → buka halaman detailnya; ubah → tetap di halaman detail.
async function simpan(fd: FormData, dasar: string, fn: (k: Ktx, id: string | null) => Promise<string>, kembali = dasar): Promise<StatusAksi> {
  const id = teks(fd, "id");
  const r = await lakukanForm(fd, (k) => fn(k, id));
  if (!r.ok) return { error: r.error };
  revalidatePath(kembali);
  if (id) { revalidatePath(`${dasar}/${id}`); redirect(`${dasar}/${id}?pesan=disimpan`); }
  redirect(`${dasar}/${r.nilai}?pesan=dibuat`);
}

type FnAktif = (k: Ktx, id: string, aktif: boolean, alasan: string) => Promise<void>;
async function aturAktif(fd: FormData, dasar: string, fn: FnAktif): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const aktif = fd.get("aktif") === "1";
  const r = await lakukanForm(fd, (k) => fn(k, id, aktif, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath(dasar); revalidatePath(`${dasar}/${id}`);
  return { ok: aktif ? "Diaktifkan kembali." : "Dinonaktifkan. Riwayat transaksinya tetap tersimpan." };
}

// ------------------------------------------------------------------ barang
export async function aksiSimpanBarang(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/data-induk/barang", (k, id) => simpanBarang(k, id, {
    nama: teks(fd, "nama") ?? "", partNumber: teks(fd, "partNumber"), merk: teks(fd, "merk"), kategoriId: teks(fd, "kategoriId"),
    satuanId: teks(fd, "satuanId") ?? "", posisiRak: teks(fd, "posisiRak"),
    batasMin: angkaAtauNull(fd, "batasMin"), batasRop: angkaAtauNull(fd, "batasRop"), batasMax: angkaAtauNull(fd, "batasMax"),
  }));
}
export async function aksiAktifBarang(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/data-induk/barang", aturAktifBarang); }
export async function aksiTambahKodeLama(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => tambahKodeLama(k, id, teks(fd, "kodeLama") ?? "", teks(fd, "sumber") ?? "", teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/data-induk/barang/${id}`);
  return { ok: "Kode lama dipetakan." };
}

// ------------------------------------------------------------------ site & gudang
export async function aksiSimpanSite(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/data-induk/site", (k, id) => simpanSite(k, id, { kode: teks(fd, "kode") ?? "", nama: teks(fd, "nama") ?? "" }));
}
export async function aksiAktifSite(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/data-induk/site", aturAktifSite); }
export async function aksiSimpanGudang(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/data-induk/gudang", (k, id) => simpanGudang(k, id, { siteId: teks(fd, "siteId") ?? "", kode: teks(fd, "kode") ?? "", nama: teks(fd, "nama") ?? "" }));
}
export async function aksiAktifGudang(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/data-induk/gudang", aturAktifGudang); }

// ------------------------------------------------------------------ satuan & kategori
export async function aksiSimpanSatuan(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/data-induk/satuan", (k, id) => simpanSatuan(k, id, { kode: teks(fd, "kode") ?? "", nama: teks(fd, "nama") ?? "" }));
}
export async function aksiAktifSatuan(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/data-induk/satuan", aturAktifSatuan); }
export async function aksiSimpanKategori(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/data-induk/kategori", (k, id) => simpanKategori(k, id, { nama: teks(fd, "nama") ?? "" }));
}
export async function aksiAktifKategori(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/data-induk/kategori", aturAktifKategori); }

// ------------------------------------------------------------------ vendor
export async function aksiSimpanVendor(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  return simpan(fd, "/pembelian/vendor", (k, id) => simpanVendor(k, id, {
    nama: teks(fd, "nama") ?? "", kontak: teks(fd, "kontak"), telepon: teks(fd, "telepon"), email: teks(fd, "email"), alamat: teks(fd, "alamat"), catatan: teks(fd, "catatan"),
  }));
}
export async function aksiAktifVendor(_: StatusAksi, fd: FormData) { return aturAktif(fd, "/pembelian/vendor", aturAktifVendor); }
