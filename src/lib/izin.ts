// Model hak akses KTU OMS (sesuai ROLE_PERMISSION_MATRIX.md).
// File ini murni (tanpa database) agar mudah diuji.

export type Peran = "ADMIN" | "MANAJEMEN" | "KARYAWAN";

/** Semua kunci izin. Format: modul.aksi atau modul.subjek.aksi */
export const DAFTAR_IZIN = {
  "dashboard.lihat": "Lihat beranda",
  "karyawan.lihat": "Lihat data karyawan",
  "karyawan.kelola": "Tambah/ubah data karyawan",
  "karyawan.pribadi.lihat": "Lihat data pribadi karyawan (L4)",
  "karyawan.pribadi.kelola": "Ubah data pribadi karyawan (L4)",
  "master.lihat": "Lihat data induk",
  "master.kelola": "Kelola data induk",
  "stok.lihat": "Lihat sisa stok & riwayat",
  "stok.masuk.buat": "Catat barang masuk",
  "stok.keluar.buat": "Catat barang keluar",
  "koreksi.buat": "Ajukan koreksi stok",
  "sj.lihat": "Lihat surat jalan",
  "sj.buat": "Buat & kirim surat jalan",
  "sj.terima": "Konfirmasi kiriman diterima di site",
  "pr.lihat": "Lihat permintaan barang",
  "pr.buat": "Buat permintaan barang",
  "po.lihat": "Lihat purchase order",
  "po.buat": "Buat PO, revisi PO, catat penawaran",
  "penerimaan.lihat": "Lihat penerimaan barang",
  "penerimaan.buat": "Catat penerimaan barang & retur",
  "faktur.lihat": "Lihat faktur & nota",
  "faktur.buat": "Catat faktur & nota kredit/debit",
  "harga.lihat": "Lihat harga & nilai transaksi (L3)",
  "vendor.lihat": "Lihat vendor (L3)",
  "insentif.lihat": "Lihat modul insentif",
  "ritase.buat": "Catat ritase",
  "insentif.nilai.lihat": "Lihat nilai insentif per driver (L4)",
  "laporan.lihat": "Lihat laporan",
  "ekspor": "Ekspor data",
  "audit.lihat": "Lihat jejak audit",
  "arahan.kelola": "Ubah arahan manajemen",
} as const;

export type Izin = keyof typeof DAFTAR_IZIN;

/** Hanya Admin (tidak bisa diberikan lewat peran fungsional). */
export const IZIN_KHUSUS_ADMIN = ["akun.kelola", "konfigurasi.kelola", "impor"] as const;

/** Izin yang hanya untuk Admin & Manajemen dan tidak pernah bisa diberikan ke Karyawan lewat peran fungsional. */
export const IZIN_KHUSUS_PIMPINAN = ["konfigurasi.lihat"] as const;
const TIDAK_UNTUK_KARYAWAN: string[] = [...IZIN_KHUSUS_ADMIN, ...IZIN_KHUSUS_PIMPINAN];

/** MANAJEMEN: baca-saja secara default [SPEC]. Cakupan: semua site (TERTUNDA Q-ROLE-2). */
export const IZIN_MANAJEMEN: (Izin | (typeof IZIN_KHUSUS_PIMPINAN)[number])[] = [
  "dashboard.lihat", "karyawan.lihat", "master.lihat", "stok.lihat", "sj.lihat",
  "pr.lihat", "po.lihat", "penerimaan.lihat", "faktur.lihat",
  "harga.lihat", // [USULAN] ROLE_PERMISSION_MATRIX §3
  "vendor.lihat", "insentif.lihat", "laporan.lihat", "audit.lihat", "arahan.kelola",
  "konfigurasi.lihat", // baca-saja halaman Pengaturan; mengubah tetap khusus Admin
];

export const IZIN_DASAR_KARYAWAN: Izin[] = ["dashboard.lihat"];

/** Draf peran fungsional (BUSINESS_REQUIREMENTS §9.4). Final TERTUNDA Q-ROLE-1. */
export const PERAN_FUNGSIONAL_DRAF: { kode: string; nama: string; deskripsi: string; izin: Izin[] }[] = [
  {
    kode: "LOGISTIK_GUDANG", nama: "Logistik Gudang",
    deskripsi: "Catat barang masuk/keluar, surat jalan, penerimaan barang, koreksi stok",
    izin: ["stok.lihat", "stok.masuk.buat", "stok.keluar.buat", "koreksi.buat", "sj.lihat", "sj.buat",
      "penerimaan.lihat", "penerimaan.buat", "po.lihat", "master.lihat"],
  },
  {
    kode: "PIC_SITE", nama: "PIC Site",
    deskripsi: "Terima kiriman di site, lihat stok site, buat permintaan barang",
    izin: ["stok.lihat", "sj.lihat", "sj.terima", "pr.lihat", "pr.buat", "master.lihat"],
  },
  {
    kode: "PURCHASING", nama: "Purchasing",
    deskripsi: "Permintaan barang, penawaran vendor, PO, riwayat pembelian, faktur",
    izin: ["pr.lihat", "pr.buat", "po.lihat", "po.buat", "penerimaan.lihat", "faktur.lihat", "faktur.buat",
      "harga.lihat", "vendor.lihat", "master.lihat"],
  },
  {
    kode: "TIMEKEEPER", nama: "Pengawas / Timekeeper",
    deskripsi: "Catat ritase driver",
    izin: ["insentif.lihat", "ritase.buat", "master.lihat"],
  },
  {
    kode: "HR_PAYROLL", nama: "HR / Payroll",
    deskripsi: "Data karyawan. Akses data pribadi (L4) TERTUNDA Q-SEC-3",
    izin: ["karyawan.lihat", "karyawan.kelola"],
  },
];

/** Jenis dokumen yang memerlukan persetujuan. Siapa penyetujunya TERTUNDA (Q-PO-1, Q-ARCH-9/14/15). */
export const JENIS_PERSETUJUAN = {
  PR: "Permintaan barang",
  PO: "Purchase order & revisi PO",
  KOREKSI_STOK: "Koreksi stok (penyesuaian/pembalikan)",
  RETUR: "Retur ke vendor",
  FAKTUR: "Faktur vendor",
  NOTA: "Nota kredit/debit",
  ATURAN: "Versi aturan (tarif, dll.)",
  KOREKSI_RITASE: "Koreksi ritase",
  TUTUP_PERIODE: "Penutupan periode insentif",
} as const;
export type JenisPersetujuan = keyof typeof JENIS_PERSETUJUAN;

/** Transaksi berisiko tinggi (arsitektur §8.1.3, USULAN). Pembuat ≠ penyetuju MUTLAK. */
export const BERISIKO_TINGGI: JenisPersetujuan[] = ["PO", "KOREKSI_STOK", "RETUR", "FAKTUR", "NOTA", "ATURAN", "KOREKSI_RITASE", "TUTUP_PERIODE"];

export interface Grant { izin: string; siteId: string | null; gudangId: string | null }
export interface Penugasan { jenis: string; siteId: string | null }

export interface PenggunaAkses {
  id: string;
  peran: Peran;
  grants: Grant[];          // hanya KARYAWAN
  penugasan: Penugasan[];   // kewenangan setuju/tolak (MANAJEMEN/KARYAWAN)
}

export interface Lokasi { gudangId: string; siteId: string }

/** Apakah pengguna memegang izin di cakupan mana pun. */
export function punya(u: PenggunaAkses, izin: string): boolean {
  if (u.peran === "ADMIN") return true;
  if (u.peran === "MANAJEMEN") return (IZIN_MANAJEMEN as string[]).includes(izin);
  if (TIDAK_UNTUK_KARYAWAN.includes(izin)) return false; // walau tercantum di peran fungsional
  return (IZIN_DASAR_KARYAWAN as string[]).includes(izin) || u.grants.some((g) => g.izin === izin);
}

/** Apakah pengguna memegang izin untuk gudang tertentu. */
export function bolehDiGudang(u: PenggunaAkses, izin: string, lok: Lokasi): boolean {
  if (u.peran !== "KARYAWAN") return punya(u, izin);
  return u.grants.some((g) => g.izin === izin && (
    (g.siteId === null && g.gudangId === null) || g.gudangId === lok.gudangId || g.siteId === lok.siteId));
}

/** Apakah pengguna memegang izin untuk site tertentu (izin bercakupan gudang di site itu juga dihitung). */
export function bolehDiSite(u: PenggunaAkses, izin: string, siteId: string, gudangKeSite: Map<string, string>): boolean {
  if (u.peran !== "KARYAWAN") return punya(u, izin);
  return u.grants.some((g) => g.izin === izin && (
    (g.siteId === null && g.gudangId === null) || g.siteId === siteId ||
    (g.gudangId !== null && gudangKeSite.get(g.gudangId) === siteId)));
}

/** Daftar gudang tempat izin berlaku: "SEMUA" atau daftar id. */
export function cakupanGudang(u: PenggunaAkses, izin: string, semua: Lokasi[]): "SEMUA" | string[] {
  if (u.peran !== "KARYAWAN") return punya(u, izin) ? "SEMUA" : [];
  const gs = u.grants.filter((g) => g.izin === izin);
  if (gs.some((g) => g.siteId === null && g.gudangId === null)) return "SEMUA";
  return semua.filter((l) => gs.some((g) => g.gudangId === l.gudangId || g.siteId === l.siteId)).map((l) => l.gudangId);
}

/** Daftar site tempat izin berlaku. */
export function cakupanSite(u: PenggunaAkses, izin: string, semua: Lokasi[], semuaSite: string[]): "SEMUA" | string[] {
  if (u.peran !== "KARYAWAN") return punya(u, izin) ? "SEMUA" : [];
  const gs = u.grants.filter((g) => g.izin === izin);
  if (gs.some((g) => g.siteId === null && g.gudangId === null)) return "SEMUA";
  const set = new Set<string>();
  for (const g of gs) {
    if (g.siteId) set.add(g.siteId);
    if (g.gudangId) { const l = semua.find((x) => x.gudangId === g.gudangId); if (l) set.add(l.siteId); }
  }
  return semuaSite.filter((s) => set.has(s));
}

export interface HasilCek { ok: boolean; alasan?: string }

/**
 * Bolehkah pengguna menyetujui/menolak dokumen ini?
 * - Pembuat tidak pernah boleh memutus dokumennya sendiri (berlaku untuk Admin juga).
 * - Admin: semua jenis dokumen. Lainnya: hanya bila ditugaskan (jenis × site).
 */
export function bolehMemutus(u: PenggunaAkses, jenis: JenisPersetujuan, siteId: string | null, pelakuDokumen: string[]): HasilCek {
  if (pelakuDokumen.includes(u.id)) {
    return { ok: false, alasan: "Anda tidak bisa menyetujui atau menolak dokumen yang Anda buat sendiri. Minta orang lain yang berwenang." };
  }
  if (u.peran === "ADMIN") return { ok: true };
  const ok = u.penugasan.some((p) => p.jenis === jenis && (p.siteId === null || p.siteId === siteId));
  return ok ? { ok: true } : { ok: false, alasan: "Anda belum ditugaskan untuk menyetujui dokumen jenis ini." };
}

/** Apakah pengguna punya penugasan persetujuan (untuk menampilkan menu Persetujuan). */
export function adaPenugasan(u: PenggunaAkses): boolean {
  return u.peran === "ADMIN" || u.penugasan.length > 0;
}
