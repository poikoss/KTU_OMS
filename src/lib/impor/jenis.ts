import type { BarisBerkas, Sel } from "./berkas";

/*
 * Format templat impor data induk. Ini format TEMPLAT KTU-OMS, bukan format resmi workbook KTU
 * (format resmi belum ditetapkan). Batas panjang & aturan mengikuti layanan Data Induk
 * (src/lib/services/master.ts), yang tetap dipakai lagi saat baris diterapkan.
 */
export type JenisImpor = "satuan" | "kategori" | "site" | "gudang" | "barang" | "vendor";
type JenisKolom = "teks" | "kode" | "angka" | "email" | "telepon";
export interface KolomImpor { kunci: string; wajib: boolean; maks: number; jenis: JenisKolom; ket: string; contoh: string }

const k = (kunci: string, wajib: boolean, maks: number, jenis: JenisKolom, ket: string, contoh: string): KolomImpor => ({ kunci, wajib, maks, jenis, ket, contoh });

export const JENIS_IMPOR: Record<JenisImpor, { label: string; ket: string; kolom: KolomImpor[] }> = {
  satuan: { label: "Satuan", ket: "Satuan barang (PCS, LTR, …). Impor sebelum barang.", kolom: [
    k("kode", true, 20, "kode", "Huruf kapital/angka/tanda minus, tanpa spasi. Permanen setelah dibuat.", "BOX"),
    k("nama", true, 60, "teks", "Nama satuan.", "Kotak"),
  ] },
  kategori: { label: "Kategori", ket: "Kelompok barang. Impor sebelum barang bila barang memakai kategori baru.", kolom: [
    k("nama", true, 80, "teks", "Nama kategori. Tidak boleh sama dengan kategori yang sudah ada (huruf besar/kecil dianggap sama).", "Suku cadang contoh"),
  ] },
  site: { label: "Site", ket: "Lokasi kerja. Impor sebelum gudang.", kolom: [
    k("kode", true, 20, "kode", "Huruf kapital/angka/tanda minus, tanpa spasi. Permanen setelah dibuat.", "SITE-CONTOH"),
    k("nama", true, 120, "teks", "Nama site.", "Site Contoh"),
  ] },
  gudang: { label: "Gudang", ket: "Gudang di sebuah site. Site harus sudah ada dan aktif.", kolom: [
    k("kode_site", true, 20, "kode", "Kode site yang sudah terdaftar dan aktif.", "SITE-CONTOH"),
    k("kode", true, 20, "kode", "Kode gudang. Huruf kapital/angka/tanda minus. Permanen setelah dibuat.", "GDG-CONTOH"),
    k("nama", true, 120, "teks", "Nama gudang.", "Gudang Contoh"),
  ] },
  barang: { label: "Barang", ket: "Kode barang (BRG-…) dibuat sistem. Satuan dan kategori harus sudah ada dan aktif.", kolom: [
    k("nama", true, 200, "teks", "Nama barang.", "Filter contoh tipe Z"),
    k("satuan", true, 20, "kode", "Kode satuan yang sudah terdaftar dan aktif (mis. PCS).", "PCS"),
    k("kategori", false, 80, "teks", "Nama kategori yang sudah terdaftar dan aktif. Boleh kosong.", "Suku cadang contoh"),
    k("part_number", false, 100, "teks", "Part number. Bersama merk, tidak boleh sama dengan barang lain.", "CONTOH-PN-01"),
    k("merk", false, 80, "teks", "Merk.", "Merk Contoh"),
    k("posisi_rak", false, 40, "teks", "Posisi rak di gudang.", "R1-A"),
    k("batas_min", false, 0, "angka", "Angka ≥ 0, titik sebagai desimal.", "5"),
    k("batas_rop", false, 0, "angka", "Batas pesan ulang. Tidak boleh di atas batas_max.", "10"),
    k("batas_max", false, 0, "angka", "Batas maksimum. Tidak boleh di bawah batas_min.", "50"),
  ] },
  vendor: { label: "Vendor", ket: "Kode vendor (VND-…) dibuat sistem. Nama tidak boleh sama dengan vendor yang sudah ada.", kolom: [
    k("nama", true, 160, "teks", "Nama vendor.", "CV Vendor Contoh"),
    k("kontak", false, 200, "teks", "Nama orang yang bisa dihubungi.", "Bapak Contoh"),
    k("telepon", false, 40, "telepon", "Angka, spasi, +, -, tanda kurung.", "0812 0000 0000"),
    k("email", false, 120, "email", "Alamat email.", "vendor@contoh.test"),
    k("alamat", false, 300, "teks", "Alamat.", "Jl. Contoh No. 1"),
    k("catatan", false, 500, "teks", "Catatan.", ""),
  ] },
};
export const DAFTAR_JENIS = Object.keys(JENIS_IMPOR) as JenisImpor[];
export const jenisSah = (v: unknown): v is JenisImpor => typeof v === "string" && v in JENIS_IMPOR;

export const normalJudul = (s: string) => s.trim().toLowerCase().replace(/\*+$/, "").trim().replace(/[\s-]+/g, "_");
const KODE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const KONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Memeriksa baris judul. Kesalahan di sini menolak seluruh berkas (bukan karantina per baris). */
export function petakanJudul(jenis: JenisImpor, judul: Sel[]): { indeks: Record<string, number>; galat: string[] } {
  const def = JENIS_IMPOR[jenis].kolom, galat: string[] = [], indeks: Record<string, number> = {};
  const nama = judul.map((s) => normalJudul(s.nilai));
  while (nama.length && nama[nama.length - 1] === "") nama.pop();
  if (!nama.length) return { indeks, galat: ["Baris pertama (judul kolom) kosong. Gunakan templat yang disediakan."] };
  nama.forEach((n, i) => {
    if (!n) { galat.push(`Judul kolom ke-${i + 1} kosong.`); return; }
    if (!def.some((d) => d.kunci === n)) galat.push(`Kolom "${judul[i].nilai.trim()}" tidak dikenal untuk impor ${JENIS_IMPOR[jenis].label.toLowerCase()}.`);
    else if (n in indeks) galat.push(`Kolom "${n}" muncul lebih dari sekali.`);
    else indeks[n] = i;
  });
  const hilang = def.filter((d) => d.wajib && !(d.kunci in indeks)).map((d) => d.kunci);
  if (hilang.length) galat.push(`Kolom wajib tidak ada: ${hilang.join(", ")}.`);
  return { indeks, galat };
}

export type DataBaris = Record<string, string | number | null>;

/** Pemeriksaan isi satu baris tanpa database: wajib, panjang, format, rumus/karakter berbahaya. */
export function periksaIsi(jenis: JenisImpor, indeks: Record<string, number>, b: BarisBerkas): { mentah: Record<string, string>; data: DataBaris; kesalahan: string[] } {
  const mentah: Record<string, string> = {}, data: DataBaris = {}, kesalahan: string[] = [];
  for (const d of JENIS_IMPOR[jenis].kolom) {
    const i = indeks[d.kunci];
    const sel = i === undefined ? undefined : b.sel[i];
    const asli = sel?.nilai ?? "";
    if (i !== undefined) mentah[d.kunci] = asli;
    const v = asli.trim();
    if (sel?.rumus) { kesalahan.push(`${d.kunci}: berisi rumus Excel. Salin-tempel sebagai nilai (Paste Values) lalu unggah ulang.`); continue; }
    if (sel?.galat) { kesalahan.push(`${d.kunci}: berisi galat Excel (mis. #N/A).`); continue; }
    if (!v) { if (d.wajib) kesalahan.push(`${d.kunci}: wajib diisi.`); data[d.kunci] = null; continue; }
    if (KONTROL.test(v)) { kesalahan.push(`${d.kunci}: berisi karakter kontrol yang tidak diizinkan.`); continue; }
    if (/^[=@]/.test(v) || (/^[+-]/.test(v) && !/^[+-]?[\d\s().-]+$/.test(v))) { kesalahan.push(`${d.kunci}: diawali karakter rumus (= + - @). Hapus karakter itu bila bukan bagian dari data.`); continue; }
    if (d.jenis === "angka") {
      if (/,/.test(v)) { kesalahan.push(`${d.kunci}: gunakan titik sebagai pemisah desimal, tanpa pemisah ribuan ("${v}").`); continue; }
      const n = Number(v);
      if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v) || !Number.isFinite(n)) { kesalahan.push(`${d.kunci}: harus berupa angka ("${v}").`); continue; }
      if (n < 0 || n >= 1e11) { kesalahan.push(`${d.kunci}: harus angka 0 sampai 99.999.999.999.`); continue; }
      if (Math.round(n * 1000) / 1000 !== n) { kesalahan.push(`${d.kunci}: maksimal 3 angka di belakang titik.`); continue; }
      data[d.kunci] = n; continue;
    }
    if (v.length > d.maks) { kesalahan.push(`${d.kunci}: maksimal ${d.maks} karakter (terisi ${v.length}).`); continue; }
    if (d.jenis === "kode") {
      const up = v.toUpperCase();
      if (!KODE.test(up)) { kesalahan.push(`${d.kunci}: hanya huruf, angka, dan tanda minus, tanpa spasi ("${v}").`); continue; }
      data[d.kunci] = up; continue;
    }
    if (d.jenis === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { kesalahan.push(`${d.kunci}: format email tidak benar.`); continue; }
    if (d.jenis === "telepon" && !/^[0-9+()\-.\s]{5,40}$/.test(v)) { kesalahan.push(`${d.kunci}: hanya angka, spasi, +, -, dan tanda kurung.`); continue; }
    data[d.kunci] = v.replace(/\s+/g, " ");
  }
  if (jenis === "barang") {
    const n = (x: string) => (typeof data[x] === "number" ? (data[x] as number) : null);
    const min = n("batas_min"), rop = n("batas_rop"), max = n("batas_max");
    if (min !== null && max !== null && min > max) kesalahan.push("batas_min tidak boleh lebih besar dari batas_max.");
    if (rop !== null && max !== null && rop > max) kesalahan.push("batas_rop tidak boleh lebih besar dari batas_max.");
  }
  return { mentah, data, kesalahan };
}

/** Kunci keunikan per jenis (untuk deteksi ganda di berkas & di database). */
export function kunciUnik(jenis: JenisImpor, d: DataBaris): string | null {
  const s = (x: string) => (typeof d[x] === "string" ? (d[x] as string).toLowerCase() : "");
  switch (jenis) {
    case "satuan": case "site": case "gudang": return s("kode") || null;
    case "kategori": case "vendor": return s("nama") || null;
    case "barang": return s("part_number") ? `pn:${s("part_number")}|${s("merk")}` : s("nama") ? `nama:${s("nama")}` : null;
  }
}

export const barisKosong = (b: BarisBerkas) => b.sel.every((s) => !s.nilai.trim() && !s.rumus);
