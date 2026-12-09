// Perhitungan nilai dokumen pembelian. Murni, tanpa database, mudah diuji.
// Hanya aritmetika yang tertulis di dokumen; aturan pajak & urutan diskon-pajak
// TERTUNDA (Q-PO-3), jadi PPN diisi sesuai dokumen, bukan dihitung sistem.

export type BentukDiskon = "PERSEN" | "NOMINAL" | null;

export interface BarisHarga { qty: number; harga: number; diskonBentuk: BentukDiskon; diskonNilai: number }

const sen = (n: number) => Math.round(n * 100);
const rp = (s: number) => s / 100;

export function hitungBaris(b: BarisHarga): { bruto: number; diskonRupiah: number; subtotal: number } {
  if (!(b.qty >= 0) || !(b.harga >= 0)) throw new Error("Qty dan harga tidak boleh negatif");
  const bruto = sen(b.qty * b.harga);
  let diskon = 0;
  if (b.diskonBentuk === "PERSEN") {
    if (b.diskonNilai < 0 || b.diskonNilai > 100) throw new Error("Diskon persen harus antara 0 dan 100");
    diskon = Math.round((bruto * b.diskonNilai) / 100);
  } else if (b.diskonBentuk === "NOMINAL") {
    if (b.diskonNilai < 0) throw new Error("Diskon tidak boleh negatif");
    diskon = sen(b.diskonNilai);
  }
  if (diskon > bruto) throw new Error("Diskon lebih besar dari nilai baris");
  return { bruto: rp(bruto), diskonRupiah: rp(diskon), subtotal: rp(bruto - diskon) };
}

export function hitungTotal(subtotals: number[], diskonDokumen: number, ppnNilai: number, biayaTambahan: number): number {
  if (diskonDokumen < 0 || ppnNilai < 0 || biayaTambahan < 0) throw new Error("Nilai tidak boleh negatif");
  const s = subtotals.reduce((a, b) => a + sen(b), 0);
  if (sen(diskonDokumen) > s) throw new Error("Diskon dokumen lebih besar dari jumlah baris");
  return rp(s - sen(diskonDokumen) + sen(ppnNilai) + sen(biayaTambahan));
}

/** Apakah total tertulis di dokumen vendor berbeda dari hitungan (toleransi 1 rupiah pembulatan). */
export const totalBeda = (hitung: number, tertulis: number | null) =>
  tertulis !== null && Math.abs(sen(hitung) - sen(tertulis)) > 100;

export interface PosisiBaris {
  dipesan: number; dikirimVendor: number | null; datang: number; baik: number; ditolak: number;
  dikembalikan: number; ditagih: number;
  /** Sisa belum diterima: rentang, karena aturannya TERTUNDA Q-ARCH-14 (arsitektur §6.3.6). */
  sisaMin: number; sisaMax: number;
}

/**
 * Posisi kuantitas per baris PO, dihitung dari dokumen (tidak disimpan).
 * sisaMin = dipesan − datang − kekurangan/tolak/retur dianggap tidak ditunggu → tidak kurang dari 0.
 * sisaMax = dipesan − (baik − dikembalikan) → semua kekurangan/tolak/retur masih ditunggu.
 */
export function posisiBaris(input: {
  dipesan: number;
  penerimaan: { sjVendor: number | null; datang: number; baik: number; ditolak: number }[];
  dikembalikan: number;
  faktur: number[];
  nota: { jenis: "KREDIT" | "DEBIT"; qty: number }[];
}): PosisiBaris {
  const jumlah = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const datang = jumlah(input.penerimaan.map((p) => p.datang));
  const baik = jumlah(input.penerimaan.map((p) => p.baik));
  const ditolak = jumlah(input.penerimaan.map((p) => p.ditolak));
  const sj = input.penerimaan.every((p) => p.sjVendor === null) ? null : jumlah(input.penerimaan.map((p) => p.sjVendor ?? p.datang));
  const ditagih = jumlah(input.faktur) + jumlah(input.nota.map((n) => (n.jenis === "KREDIT" ? -n.qty : n.qty)));
  const dipegang = baik - input.dikembalikan;
  const kurangKirim = sj === null ? 0 : Math.max(0, sj - datang);
  const sisaMax = Math.max(0, input.dipesan - dipegang);
  const sisaMin = Math.max(0, sisaMax - kurangKirim - ditolak - input.dikembalikan);
  return { dipesan: input.dipesan, dikirimVendor: sj, datang, baik, ditolak, dikembalikan: input.dikembalikan, ditagih, sisaMin, sisaMax };
}
