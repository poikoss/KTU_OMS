import type { Langkah } from "@/components/ui";

type Dok = { status: string; pembuat?: string | null; dibuat_pada?: string | Date | null; pemutus?: string | null; diputus_pada?: string | Date | null; catatan_putusan?: string | null };

/** Langkah riwayat untuk dokumen ber-maker-checker (DIAJUKAN → DISETUJUI/DITOLAK/DIBATALKAN), dari kolom dokumen saja. */
export function langkahPutusan(d: Dok): Langkah[] {
  const l: Langkah[] = [{ label: "Diajukan", oleh: d.pembuat, waktu: d.dibuat_pada, nada: "netral" }];
  if (d.status === "DIAJUKAN") l.push({ label: "Menunggu keputusan", nada: "tunggu" });
  else if (d.status === "DISETUJUI") l.push({ label: "Disetujui", oleh: d.pemutus, waktu: d.diputus_pada, catatan: d.catatan_putusan, nada: "baik" });
  else if (d.status === "DITOLAK") l.push({ label: "Ditolak", oleh: d.pemutus, waktu: d.diputus_pada, catatan: d.catatan_putusan, nada: "bahaya" });
  else if (d.status === "DIBATALKAN") l.push({ label: "Dibatalkan", oleh: d.pemutus, waktu: d.diputus_pada, catatan: d.catatan_putusan, nada: "netral" });
  return l;
}
