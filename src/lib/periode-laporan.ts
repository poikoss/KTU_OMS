// Logika murni Dashboard Laporan: membaca saringan, menentukan periode pembanding, dan menghitung perubahan.
// Tanpa database, agar mudah diuji (tests/unit/periode-laporan.test.ts).
import { Salah } from "./galat";

export type Banding = "sebelumnya" | "tahun-lalu" | "tidak";
export type Satuan = "day" | "week" | "month";
export interface SaringanLaporan {
  dari: string; sampai: string;
  site: string | null; gudang: string | null; kategori: string | null;
  banding: Banding;
  /** Lebar ember waktu untuk grafik tren, ditentukan dari panjang periode. */
  satuan: Satuan;
}
export interface Rentang { dari: string; sampai: string }

const TGL = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HARI_MS = 86_400_000;
export const MAKS_HARI = 366;

const keTgl = (d: Date) => d.toISOString().slice(0, 10);
const dariTgl = (s: string) => new Date(`${s}T00:00:00Z`);
export const tambahHari = (s: string, n: number) => keTgl(new Date(dariTgl(s).getTime() + n * HARI_MS));
/** Jumlah hari inklusif. */
export const panjangHari = (r: Rentang) => Math.round((dariTgl(r.sampai).getTime() - dariTgl(r.dari).getTime()) / HARI_MS) + 1;

function tanggalSah(v: string | undefined, label: string): string | null {
  if (!v) return null;
  if (!TGL.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) || keTgl(dariTgl(v)) !== v) throw new Salah(`${label} tidak sah. Gunakan format tanggal yang benar.`);
  return v;
}
function idSah(v: string | undefined, label: string): string | null {
  if (!v) return null;
  if (!UUID.test(v)) throw new Salah(`Pilihan ${label} tidak sah.`);
  return v;
}

/** Periode bawaan: awal bulan, 5 bulan lalu (6 bulan kalender termasuk bulan berjalan) s.d. hari ini. */
export function periodeBawaan(hariIni: string): Rentang {
  const d = dariTgl(hariIni);
  const awal = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 5, 1));
  return { dari: keTgl(awal), sampai: hariIni };
}

/** Lebar ember tren: harian ≤ 31 hari, mingguan ≤ 120 hari, selebihnya bulanan. */
export function satuanUntuk(r: Rentang): Satuan {
  const n = panjangHari(r);
  return n <= 31 ? "day" : n <= 120 ? "week" : "month";
}

export function bacaSaringan(sp: Record<string, string | undefined>, hariIni: string): SaringanLaporan {
  const bawaan = periodeBawaan(hariIni);
  const dari = tanggalSah(sp.dari, "Tanggal awal") ?? bawaan.dari;
  const sampai = tanggalSah(sp.sampai, "Tanggal akhir") ?? bawaan.sampai;
  if (dari > sampai) throw new Salah("Tanggal awal tidak boleh lebih akhir dari tanggal akhir.");
  if (panjangHari({ dari, sampai }) > MAKS_HARI) throw new Salah(`Periode paling panjang ${MAKS_HARI} hari. Persempit rentang tanggal.`);
  // Formulir GET mengirim pilihan kosong sebagai string kosong ("banding=") → pilihan bawaan.
  const banding = (sp.banding || "sebelumnya") as Banding;
  if (!["sebelumnya", "tahun-lalu", "tidak"].includes(banding)) throw new Salah("Pilihan periode pembanding tidak sah.");
  return {
    dari, sampai, banding, satuan: satuanUntuk({ dari, sampai }),
    site: idSah(sp.site, "site"), gudang: idSah(sp.gudang, "gudang"), kategori: idSah(sp.kategori, "kategori"),
  };
}

/** Geser satu tanggal sejumlah tahun; 29 Feb pada tahun non-kabisat menjadi 28 Feb (tetap di bulan yang sama). */
function geserTahun(s: string, n: number): string {
  const [y, m, d] = s.split("-").map(Number);
  const akhirBulan = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return keTgl(new Date(Date.UTC(y + n, m - 1, Math.min(d, akhirBulan))));
}

/**
 * Periode pembanding:
 * - "sebelumnya": rentang sepanjang periode terpilih, tepat sebelum tanggal awalnya (tidak tumpang tindih);
 * - "tahun-lalu": tanggal yang sama, satu tahun sebelumnya.
 */
export function periodePembanding(f: Pick<SaringanLaporan, "dari" | "sampai" | "banding">): Rentang | null {
  if (f.banding === "tidak") return null;
  if (f.banding === "tahun-lalu") return { dari: geserTahun(f.dari, -1), sampai: geserTahun(f.sampai, -1) };
  const n = panjangHari(f);
  return { dari: tambahHari(f.dari, -n), sampai: tambahHari(f.dari, -1) };
}

export type Perubahan =
  | { jenis: "tidak-ada" }                       // salah satu nilai tidak tersedia
  | { jenis: "sama" }
  | { jenis: "baru"; selisih: number }            // pembanding 0, sekarang > 0: persen tidak bermakna
  | { jenis: "berubah"; selisih: number; persen: number };

/** Perubahan nilai terhadap pembanding. null = data tidak tersedia (bukan nol). */
export function hitungPerubahan(kini: number | null, dulu: number | null): Perubahan {
  if (kini === null || dulu === null) return { jenis: "tidak-ada" };
  const selisih = kini - dulu;
  if (selisih === 0) return { jenis: "sama" };
  if (dulu === 0) return { jenis: "baru", selisih };
  return { jenis: "berubah", selisih, persen: (selisih / Math.abs(dulu)) * 100 };
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** Label sumbu untuk satu ember waktu. */
export function labelEmber(awal: string, satuan: Satuan): string {
  const [y, m, d] = awal.split("-").map(Number);
  if (satuan === "month") return `${BULAN[m - 1]} ${String(y).slice(2)}`;
  return `${d} ${BULAN[m - 1]}`;
}
/** Label lengkap untuk tooltip/tabel; ember dipotong ke batas periode. */
export function labelEmberPanjang(awal: string, satuan: Satuan, r: Rentang): string {
  const [y, m, d] = awal.split("-").map(Number);
  if (satuan === "day") return `${d} ${BULAN[m - 1]} ${y}`;
  const akhirAsli = satuan === "week" ? tambahHari(awal, 6) : keTgl(new Date(Date.UTC(y, m, 0)));
  const mulai = awal < r.dari ? r.dari : awal;
  const akhir = akhirAsli > r.sampai ? r.sampai : akhirAsli;
  const f = (s: string) => { const [yy, mm, dd] = s.split("-").map(Number); return `${dd} ${BULAN[mm - 1]} ${yy}`; };
  if (satuan === "month" && mulai === awal && akhir === akhirAsli) return `${BULAN[m - 1]} ${y}`;
  return `${f(mulai)} – ${f(akhir)}`;
}

export type Kelengkapan = "penuh" | "sebagian" | "tidak";
/**
 * Apakah sistem sudah punya catatan selama rentang ini? `awal` = tanggal catatan pertama sumber datanya
 * (null = belum ada catatan sama sekali). "tidak" → nilai periode itu tidak tersedia (bukan nol).
 */
export function kelengkapanData(awal: string | null, r: Rentang): Kelengkapan {
  if (!awal || r.sampai < awal) return "tidak";
  return r.dari < awal ? "sebagian" : "penuh";
}

/** Tanggal akhir kalender sebuah ember (hari/minggu Senin–Minggu/bulan). */
export function akhirEmber(awal: string, satuan: Satuan): string {
  if (satuan === "day") return awal;
  if (satuan === "week") return tambahHari(awal, 6);
  const [y, m] = awal.split("-").map(Number);
  return keTgl(new Date(Date.UTC(y, m, 0)));
}
/** Ember yang terpotong batas periode (mis. bulan berjalan) — nilainya tidak sebanding dengan ember penuh. */
export function emberTidakGenap(awal: string, satuan: Satuan, r: Rentang): boolean {
  return awal < r.dari || akhirEmber(awal, satuan) > r.sampai;
}
