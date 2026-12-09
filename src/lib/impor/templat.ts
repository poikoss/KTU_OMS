import { keCsv } from "../csv";
import { MAKS_BARIS_DATA, MAKS_UKURAN, tulisXlsx } from "./berkas";
import { JENIS_IMPOR, type JenisImpor } from "./jenis";

export const ATURAN_UMUM = [
  "Judul kolom ada di baris 1 dan tidak boleh diubah. Urutan kolom bebas; kolom tidak wajib boleh dihapus.",
  "Satu baris = satu data baru. Data yang sudah ada tidak akan diubah atau ditimpa; baris seperti itu masuk karantina.",
  "Isi sebagai nilai biasa, bukan rumus. Sel berisi rumus akan dikarantina.",
  `Maksimal ${MAKS_BARIS_DATA.toLocaleString("id-ID")} baris data dan ${MAKS_UKURAN / 1024 / 1024} MB per berkas. Format .xlsx (sheet bernama "Data" atau sheet pertama) atau .csv UTF-8 (pemisah koma atau titik koma).`,
  "Urutan impor bila saling bergantung: satuan dan kategori → barang; site → gudang. Vendor kapan saja.",
  "Templat ini format KTU-OMS, bukan format resmi workbook KTU.",
];

export function templat(jenis: JenisImpor, format: "xlsx" | "csv"): { nama: string; isi: Buffer; tipe: string } {
  const def = JENIS_IMPOR[jenis];
  const judul = def.kolom.map((c) => c.kunci);
  if (format === "csv") {
    return { nama: `templat-impor-${jenis}.csv`, tipe: "text/csv; charset=utf-8", isi: Buffer.from(keCsv(judul.map((j) => ({ kunci: j, judul: j })), []), "utf8") };
  }
  const isi = tulisXlsx([
    { nama: "Data", baris: [judul], lebar: def.kolom.map((c) => Math.max(14, Math.min(40, c.kunci.length + 6))), teksKolom: 1 },
    { nama: "Petunjuk", lebar: [16, 10, 80, 26], baris: [
      ["Kolom", "Wajib", "Keterangan", "Contoh pengisian"],
      ...def.kolom.map((c) => [c.kunci, c.wajib ? "Ya" : "Tidak", c.ket, c.contoh]),
      [], ["Aturan umum"], ...ATURAN_UMUM.map((a) => ["", "", a]),
    ] },
  ]);
  return { nama: `templat-impor-${jenis}.xlsx`, tipe: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", isi };
}
