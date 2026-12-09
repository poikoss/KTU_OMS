import { adaPenugasan, punya, type PenggunaAkses } from "./izin";

export interface ItemNav { href: string; label: string; ikon: string; izin?: string; syarat?: (u: PenggunaAkses) => boolean }
export interface GrupNav { judul: string; item: ItemNav[] }

// Menu disusun menurut tugas, bukan menurut tabel (BUSINESS_REQUIREMENTS §9.2).
const SEMUA: GrupNav[] = [
  { judul: "", item: [
    { href: "/", label: "Beranda", ikon: "ri-home-5-line" },
    { href: "/persetujuan", label: "Persetujuan", ikon: "ri-checkbox-multiple-line", syarat: adaPenugasan },
  ] },
  { judul: "Gudang", item: [
    { href: "/stok", label: "Sisa Stok", ikon: "ri-stack-line", izin: "stok.lihat" },
    { href: "/stok/masuk", label: "Catat Barang Masuk", ikon: "ri-inbox-archive-line", izin: "stok.masuk.buat" },
    { href: "/stok/keluar", label: "Catat Barang Keluar", ikon: "ri-inbox-unarchive-line", izin: "stok.keluar.buat" },
    { href: "/stok/riwayat", label: "Riwayat Stok", ikon: "ri-history-line", izin: "stok.lihat" },
    { href: "/stok/koreksi", label: "Koreksi Stok", ikon: "ri-scales-3-line", izin: "stok.lihat" },
  ] },
  { judul: "Pengiriman", item: [
    { href: "/surat-jalan", label: "Surat Jalan", ikon: "ri-truck-line", izin: "sj.lihat" },
  ] },
  { judul: "Pembelian", item: [
    { href: "/pembelian/pr", label: "Permintaan Barang", ikon: "ri-file-list-3-line", izin: "pr.lihat" },
    { href: "/pembelian/po", label: "Purchase Order", ikon: "ri-shopping-bag-3-line", izin: "po.lihat" },
    { href: "/pembelian/penawaran", label: "Penawaran Vendor", ikon: "ri-price-tag-3-line", izin: "po.lihat" },
    { href: "/pembelian/vendor", label: "Vendor", ikon: "ri-store-2-line", izin: "vendor.lihat" },
  ] },
  { judul: "Orang & Insentif", item: [
    { href: "/karyawan", label: "Karyawan", ikon: "ri-team-line", izin: "karyawan.lihat" },
    { href: "/insentif", label: "Insentif Driver", ikon: "ri-steering-2-line", izin: "insentif.lihat" },
  ] },
  { judul: "Data Induk", item: [
    { href: "/data-induk", label: "Barang, Lokasi & Satuan", ikon: "ri-database-2-line", izin: "master.lihat" },
  ] },
  { judul: "Laporan", item: [
    { href: "/laporan", label: "Laporan", ikon: "ri-bar-chart-box-line", izin: "laporan.lihat" },
  ] },
  { judul: "Admin", item: [
    { href: "/admin/akun", label: "Akun & Akses", ikon: "ri-shield-user-line", izin: "akun.kelola" },
    { href: "/admin/impor", label: "Impor Data", ikon: "ri-file-upload-line", izin: "impor" },
    { href: "/admin/pengaturan", label: "Pengaturan", ikon: "ri-settings-3-line", izin: "konfigurasi.lihat" },
    { href: "/admin/audit", label: "Jejak Audit", ikon: "ri-fingerprint-line", izin: "audit.lihat" },
  ] },
];

/** Halaman yang belum dibangun: tidak ditampilkan di menu agar tidak ada tautan buntu. */
const BELUM_DIBUAT: string[] = [];
export const sudahAda = (href: string) => {
  const p = href.split(/[?#]/)[0];
  return !BELUM_DIBUAT.some((b) => p === b || p.startsWith(b + "/"));
};

export function navUntuk(u: PenggunaAkses): GrupNav[] {
  return SEMUA.map((g) => ({ ...g, item: g.item.filter((i) => sudahAda(i.href) && (!i.izin || punya(u, i.izin)) && (!i.syarat || i.syarat(u))) }))
    .filter((g) => g.item.length);
}
