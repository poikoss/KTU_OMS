"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { angkaAtauNull, angkaFd, lakukanForm, teks, uraiBaris } from "@/lib/halaman";
import {
  ajukanRetur, ajukanRevisiPO, buatPenawaran, buatPO, buatPR, catatFaktur, catatNota, catatPenerimaan,
  putusFaktur, putusNota, putusPR, putusRetur, putusRevisiPO, tutupPO,
} from "@/lib/services/pembelian";
import type { BentukDiskon } from "@/lib/hitung";
import type { StatusAksi } from "@/components/form";

const keputusan = (fd: FormData) => (fd.get("keputusan") === "TOLAK" ? "TOLAK" : "SETUJUI") as "TOLAK" | "SETUJUI";
const bentuk = (v: unknown) => (v === "PERSEN" || v === "NOMINAL" ? v : null) as BentukDiskon;

function barisHarga(fd: FormData) {
  return uraiBaris(fd.get("baris")).map((r) => ({
    barangId: r.barangId ? String(r.barangId) : null, deskripsi: String(r.deskripsi ?? ""), partNumber: r.partNumber ? String(r.partNumber) : null,
    satuan: String(r.satuan ?? ""), qty: Number(r.qty), harga: Number(r.harga), diskonBentuk: bentuk(r.diskonBentuk), diskonNilai: Number(r.diskonNilai ?? 0),
  }));
}
/** Isian per baris PO bernama `<awalan>.<poBarisId>`. */
function perBaris(fd: FormData, awalan: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [k, v] of fd.entries()) if (k.startsWith(awalan + ".")) m.set(k.slice(awalan.length + 1), String(v).trim());
  return m;
}
const n = (v: string | undefined) => (v === undefined || v === "" ? null : Number(v.replace(",", ".")));

// ------------------------------------------------------------------ PR
export async function aksiBuatPR(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatPR(k, {
    siteId: teks(fd, "siteId") ?? "", tanggal: teks(fd, "tanggal") ?? "", keperluan: teks(fd, "keperluan"),
    baris: uraiBaris(fd.get("baris")).map((x) => ({ barangId: x.barangId ? String(x.barangId) : null, deskripsi: String(x.deskripsi ?? ""), partNumber: x.partNumber ? String(x.partNumber) : null, satuan: String(x.satuan ?? ""), qty: Number(x.qty), keterangan: x.keterangan ? String(x.keterangan) : null })),
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/pr/${r.nilai}`);
}
export async function aksiPutusPR(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const id = teks(fd, "id") ?? "";
  const r = await lakukanForm(fd, (k) => putusPR(k, id, keputusan(fd), teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/pembelian/pr/${id}`);
  return { ok: "Keputusan tersimpan." };
}

// ------------------------------------------------------------------ penawaran & vendor
export async function aksiBuatPenawaran(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatPenawaran(k, {
    vendorId: teks(fd, "vendorId") ?? "", nomorVendor: teks(fd, "nomorVendor"), tanggal: teks(fd, "tanggal") ?? "",
    berlakuSampai: teks(fd, "berlakuSampai"), prId: teks(fd, "prId"), catatan: teks(fd, "catatan"), totalTertulis: angkaAtauNull(fd, "totalTertulis"),
    baris: barisHarga(fd),
  }));
  if (!r.ok) return { error: r.error };
  redirect("/pembelian/penawaran?baru=1");
}

// ------------------------------------------------------------------ PO
export async function aksiBuatPO(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => buatPO(k, {
    vendorId: teks(fd, "vendorId") ?? "", siteTujuanId: teks(fd, "siteTujuanId") ?? "", gudangTujuanId: teks(fd, "gudangTujuanId"),
    prId: teks(fd, "prId"), penawaranId: teks(fd, "penawaranId"), tanggal: teks(fd, "tanggal") ?? "",
    diskonDokumen: angkaFd(fd, "diskonDokumen"), ppnNilai: angkaFd(fd, "ppnNilai"), ppnKeterangan: teks(fd, "ppnKeterangan"),
    biayaTambahan: angkaFd(fd, "biayaTambahan"), biayaKeterangan: teks(fd, "biayaKeterangan"), totalTertulis: angkaAtauNull(fd, "totalTertulis"),
    baris: barisHarga(fd).map((b) => ({ ...b, bukanBarangStok: !b.barangId })),
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${r.nilai}`);
}

export async function aksiRevisiPO(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const qty = perBaris(fd, "qty"), harga = perBaris(fd, "harga"), db = perBaris(fd, "diskonBentuk"), dn = perBaris(fd, "diskonNilai");
  const r = await lakukanForm(fd, (k) => ajukanRevisiPO(k, poId, {
    alasan: teks(fd, "alasan") ?? "", diskonDokumen: angkaFd(fd, "diskonDokumen"), ppnNilai: angkaFd(fd, "ppnNilai"), ppnKeterangan: teks(fd, "ppnKeterangan"),
    biayaTambahan: angkaFd(fd, "biayaTambahan"), biayaKeterangan: teks(fd, "biayaKeterangan"), totalTertulis: angkaAtauNull(fd, "totalTertulis"),
    baris: [...qty.keys()].map((id) => ({ poBarisId: id, qty: n(qty.get(id)) ?? 0, harga: n(harga.get(id)) ?? 0, diskonBentuk: bentuk(db.get(id)), diskonNilai: n(dn.get(id)) ?? 0 })),
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${poId}?pesan=revisi`);
}
export async function aksiPutusRevisi(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusRevisiPO(k, teks(fd, "id") ?? "", keputusan(fd), teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/pembelian/po", "layout");
  return { ok: keputusan(fd) === "SETUJUI" ? "Disetujui. Versi ini sekarang berlaku." : "Ditolak." };
}
export async function aksiTutupPO(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const mode = fd.get("mode") === "BATALKAN" ? "BATALKAN" : "TUTUP";
  const r = await lakukanForm(fd, (k) => tutupPO(k, poId, mode, teks(fd, "alasan") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/pembelian/po/${poId}`);
  return { ok: mode === "TUTUP" ? "PO ditutup. Sisa barang tidak lagi ditunggu." : "PO dibatalkan." };
}

// ------------------------------------------------------------------ penerimaan & retur
export async function aksiTerima(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const baik = perBaris(fd, "baik"), tolak = perBaris(fd, "tolak"), sj = perBaris(fd, "sj"), alasan = perBaris(fd, "alasanTolak"), kondisi = perBaris(fd, "kondisi");
  const baris = [...baik.keys()].map((id) => ({
    poBarisId: id, qtyBaik: n(baik.get(id)) ?? 0, qtyDitolak: n(tolak.get(id)) ?? 0, qtySjVendor: n(sj.get(id)),
    alasanTolak: alasan.get(id) || null, catatanKondisi: kondisi.get(id) || null,
  })).filter((b) => b.qtyBaik > 0 || b.qtyDitolak > 0 || (b.qtySjVendor ?? 0) > 0);
  const r = await lakukanForm(fd, (k) => catatPenerimaan(k, poId, { gudangId: teks(fd, "gudangId") ?? "", tanggal: teks(fd, "tanggal") ?? "", noSjVendor: teks(fd, "noSjVendor"), catatan: teks(fd, "catatan"), baris }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${poId}?pesan=terima#penerimaan`);
}
export async function aksiAjukanRetur(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const qty = perBaris(fd, "qty");
  const baris = [...qty.entries()].map(([id, v]) => ({ penerimaanBarisId: id, qty: n(v) ?? 0 })).filter((b) => b.qty > 0);
  const r = await lakukanForm(fd, (k) => ajukanRetur(k, teks(fd, "penerimaanId") ?? "", { tanggal: teks(fd, "tanggal") ?? "", alasan: teks(fd, "alasan") ?? "", baris }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${poId}?pesan=retur#retur`);
}
export async function aksiPutusRetur(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusRetur(k, teks(fd, "id") ?? "", keputusan(fd), teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/pembelian/po", "layout");
  return { ok: "Keputusan retur tersimpan." };
}

// ------------------------------------------------------------------ faktur & nota
export async function aksiCatatFaktur(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const qty = perBaris(fd, "qty"), harga = perBaris(fd, "harga"), db = perBaris(fd, "diskonBentuk"), dn = perBaris(fd, "diskonNilai");
  const baris = [...qty.keys()].filter((id) => (n(qty.get(id)) ?? 0) > 0)
    .map((id) => ({ poBarisId: id, qty: n(qty.get(id)) ?? 0, harga: n(harga.get(id)) ?? 0, diskonBentuk: bentuk(db.get(id)), diskonNilai: n(dn.get(id)) ?? 0 }));
  const r = await lakukanForm(fd, (k) => catatFaktur(k, poId, {
    nomorFakturVendor: teks(fd, "nomorFakturVendor") ?? "", tanggalFaktur: teks(fd, "tanggalFaktur") ?? "",
    diskonDokumen: angkaFd(fd, "diskonDokumen"), ppnNilai: angkaFd(fd, "ppnNilai"), biayaTambahan: angkaFd(fd, "biayaTambahan"),
    biayaKeterangan: teks(fd, "biayaKeterangan"), totalTertulis: angkaAtauNull(fd, "totalTertulis"), baris,
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${poId}?pesan=faktur#faktur`);
}
export async function aksiPutusFaktur(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusFaktur(k, teks(fd, "id") ?? "", keputusan(fd), teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/pembelian/po", "layout");
  return { ok: "Keputusan faktur tersimpan." };
}
export async function aksiCatatNota(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const poId = teks(fd, "poId") ?? "";
  const nilai = perBaris(fd, "nilai"), qty = perBaris(fd, "qty");
  const baris = [...nilai.entries()].map(([id, v]) => ({ fakturBarisId: id, nilai: n(v) ?? 0, qty: n(qty.get(id)) ?? 0 })).filter((b) => b.nilai > 0);
  const r = await lakukanForm(fd, (k) => catatNota(k, teks(fd, "fakturId") ?? "", {
    jenis: fd.get("jenis") === "DEBIT" ? "DEBIT" : "KREDIT", nomorVendor: teks(fd, "nomorVendor"), tanggal: teks(fd, "tanggal") ?? "", alasan: teks(fd, "alasan") ?? "", baris,
  }));
  if (!r.ok) return { error: r.error };
  redirect(`/pembelian/po/${poId}?pesan=nota#faktur`);
}
export async function aksiPutusNota(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const r = await lakukanForm(fd, (k) => putusNota(k, teks(fd, "id") ?? "", keputusan(fd), teks(fd, "catatan")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/pembelian/po", "layout");
  return { ok: "Keputusan nota tersimpan." };
}
