/**
 * Label manusiawi untuk kode aksi jejak audit (mis. "stok.keluar" → "Mencatat barang keluar").
 * Hanya tampilan: kode asli tetap disimpan & ditampilkan kecil sebagai rujukan audit.
 * Kode yang tidak dikenal diubah seperlunya ("x.y_z" → "X · y z"), tidak ditebak artinya.
 */
import { JENIS_PERSETUJUAN } from "./izin";

const LABEL: Record<string, string> = {
  "auth.masuk": "Masuk ke aplikasi", "auth.keluar": "Keluar dari aplikasi", "auth.mfa": "Verifikasi kode MFA",
  "auth.mfa.aktifkan": "Mengaktifkan MFA", "auth.ganti_password": "Mengganti password",
  "akses.halaman": "Membuka halaman tanpa izin", "akses.ditolak": "Tindakan tanpa izin",
  "akun.buat": "Membuat akun", "akun.ubah": "Mengubah akun", "akun.ubah.diri": "Mengubah akun sendiri",
  "akun.reset_password": "Mereset password akun", "akun.reset_mfa": "Mereset MFA akun", "akun.buka_kunci": "Membuka kunci akun",
  "akun.peran.tambah": "Menambah peran akun", "akun.peran.hapus": "Mencabut peran akun", "akun.mfa.diri": "Mengatur MFA sendiri",
  "penugasan.tambah": "Menambah penugasan persetujuan", "penugasan.hapus": "Mencabut penugasan persetujuan",
  "stok.masuk": "Mencatat barang masuk", "stok.keluar": "Mencatat barang keluar",
  "koreksi.ajukan": "Mengajukan koreksi stok", "koreksi.buat": "Membuat koreksi stok",
  "sj.buat": "Membuat surat jalan", "sj.kirim": "Mengirim surat jalan", "sj.terima": "Menerima kiriman", "sj.batal": "Membatalkan surat jalan",
  "sj.rangkap": "Mencetak surat jalan",
  "pr.buat": "Membuat permintaan barang", "po.buat": "Membuat purchase order", "po.revisi.ajukan": "Mengajukan revisi PO",
  "po.tutup": "Menutup PO", "po.batalkan": "Membatalkan PO", "penerimaan.catat": "Mencatat penerimaan barang",
  "retur.ajukan": "Mengajukan retur", "faktur.catat": "Mencatat faktur vendor", "faktur.buat": "Mencatat faktur vendor", "nota.catat": "Mencatat nota kredit/debit",
  "penawaran.catat": "Mencatat penawaran vendor",
  "ritase.catat": "Mencatat ritase", "ritase.koreksi.ajukan": "Mengajukan koreksi ritase", "ritase.koreksi.terapkan": "Menerapkan koreksi ritase",
  "insentif.periode.buat": "Membuat periode insentif", "insentif.periode.ajukan_tutup": "Mengajukan penutupan periode",
  "insentif.periode.tutup": "Menutup periode insentif", "aturan.ajukan": "Mengajukan versi aturan",
  "karyawan.buat": "Menambah karyawan", "karyawan.ubah": "Mengubah data karyawan", "karyawan.pribadi.buka": "Membuka data pribadi karyawan",
  "karyawan.pribadi.ubah": "Mengubah data pribadi karyawan",
  "barang.buat": "Menambah barang", "barang.ubah": "Mengubah barang", "barang.kode_lama.tambah": "Menambah kode lama barang",
  "gudang.buat": "Menambah gudang", "gudang.ubah": "Mengubah gudang", "site.buat": "Menambah site", "site.ubah": "Mengubah site",
  "satuan.buat": "Menambah satuan", "satuan.ubah": "Mengubah satuan", "kategori.buat": "Menambah kategori", "kategori.ubah": "Mengubah kategori",
  "vendor.buat": "Menambah vendor", "vendor.ubah": "Mengubah vendor", "vendor.aktifkan": "Mengaktifkan vendor", "vendor.nonaktifkan": "Menonaktifkan vendor",
  "impor.unggah": "Mengunggah berkas impor", "impor.selesai": "Menyelesaikan impor", "impor.batal": "Membatalkan impor", "impor.tolak": "Menolak impor",
  "impor.gagal": "Impor gagal", "impor.unduh_asli": "Mengunduh berkas impor asli", "impor.unduh_kesalahan": "Mengunduh daftar kesalahan impor",
  "pengaturan.ubah": "Mengubah pengaturan", "arahan.ubah": "Mengubah Arahan Manajemen", "sistem.bersih_kunci_aksi": "Pembersihan token formulir (sistem)",
};

export function labelAksi(kode: string): string {
  if (LABEL[kode]) return LABEL[kode];
  // Keputusan persetujuan dan ekspor dibentuk dinamis (mis. "pr.setujui", "ekspor.posisi-stok").
  const [awal, ...sisa] = kode.split(".");
  const akhir = sisa.join(" · ").replace(/[_-]/g, " ");
  const jenis = (JENIS_PERSETUJUAN as Record<string, string>)[awal.toUpperCase()];
  if (jenis && sisa.length === 1 && sisa[0] === "setujui") return `Menyetujui · ${jenis}`;
  if (jenis && sisa.length === 1 && sisa[0] === "tolak") return `Menolak · ${jenis}`;
  if (awal === "ekspor") return `Mengekspor laporan ${akhir}`.trim();
  return `${awal.charAt(0).toUpperCase()}${awal.slice(1).replace(/[_-]/g, " ")}${akhir ? ` · ${akhir}` : ""}`;
}
