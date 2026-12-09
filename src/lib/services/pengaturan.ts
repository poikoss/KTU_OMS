import type { Db } from "../db";
import { Salah } from "../galat";
import { punya } from "../izin";
import { catat, wajibIzin, type Ktx } from "./konteks";
import { cariAudit } from "./jejak";

export async function nilaiPengaturan<T = unknown>(db: Db, kunci: string): Promise<T> {
  const r = await db.query("SELECT nilai FROM pengaturan WHERE kunci = $1", [kunci]);
  if (!r.rowCount) throw new Error(`Pengaturan ${kunci} belum ada`);
  return r.rows[0].nilai as T;
}

/*
 * Daftar pengaturan yang boleh diubah dari halaman Pengaturan. Hanya pengaturan yang SUDAH dibaca kode
 * (punya efek nyata) yang tercantum di sini. Nilai yang boleh dipilih juga terbatas pada perilaku yang
 * sudah diimplementasikan. Pengaturan baru tidak bisa dibuat dari aplikasi (tidak ada INSERT; lihat
 * migrasi 005), jadi tidak ada nilai bawaan hasil asumsi.
 */
/** Opsi yang memerlukan angka yang diketik Admin (mis. jumlah hari), bukan angka pilihan yang ditebak. */
interface AngkaOpsi { label: string; satuan: string; min: number; max: number }
interface Opsi { nilai: string; label: string; ket: string; angka?: AngkaOpsi }
interface DefPengaturan {
  judul: string; ringkas: string; tertunda: string; dipakaiDi: string;
  opsi: Opsi[]; baca: (v: unknown) => string | null; tulis: (pilihan: string, angka: number | null) => unknown;
  bacaAngka?: (v: unknown) => number | null;
}
/** Perbandingan nilai JSON tanpa bergantung urutan kunci (jsonb menyusun ulang kunci objek). */
const kanonik = (v: unknown): string => (v && typeof v === "object" && !Array.isArray(v)
  ? `{${Object.keys(v as object).sort().map((kk) => `${JSON.stringify(kk)}:${kanonik((v as Record<string, unknown>)[kk])}`).join(",")}}`
  : JSON.stringify(v));
const objek = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const DEFINISI_PENGATURAN: Record<string, DefPengaturan> = {
  stok_negatif: {
    judul: "Barang keluar saat stok tidak cukup",
    ringkas: "Apa yang terjadi bila jumlah barang keluar melebihi sisa stok tercatat di gudang.",
    tertunda: "Q-INV-3", dipakaiDi: "Semua pengurangan stok: Barang Keluar, Surat Jalan saat dikirim, koreksi/pembalikan, dan retur ke vendor",
    opsi: [
      { nilai: "TOLAK", label: "Tolak", ket: "Transaksi ditolak dengan pesan sisa stok. Saldo tidak pernah minus." },
      { nilai: "IZINKAN", label: "Izinkan, saldo boleh minus", ket: "Transaksi tetap dicatat. Saldo minus muncul di \"Perlu perhatian\" pada Beranda untuk ditelusuri." },
    ],
    baca: (v) => { const m = objek(v).mode; return m === "TOLAK" || m === "IZINKAN" ? m : null; },
    tulis: (p) => ({ mode: p }),
  },
  penerimaan_po_masuk_stok: {
    judul: "Penerimaan PO menambah stok gudang",
    ringkas: "Apakah barang baik yang diterima dari PO otomatis menambah sisa stok gudang penerima.",
    tertunda: "Q-PO-5", dipakaiDi: "Catat Penerimaan PO (berlaku untuk penerimaan baru) dan retur atas penerimaan tersebut",
    opsi: [
      { nilai: "TIDAK", label: "Tidak", ket: "Penerimaan hanya dicatat di PO. Gudang tetap mencatat Barang Masuk sendiri seperti praktik sekarang." },
      { nilai: "YA", label: "Ya, otomatis", ket: "Barang baik langsung masuk stok gudang penerima. Gudang jangan mencatat Barang Masuk lagi untuk penerimaan yang sama agar tidak terhitung dua kali. Penerimaan lama tidak berubah." },
    ],
    baca: (v) => { const a = objek(v).aktif; return a === true ? "YA" : a === false ? "TIDAK" : null; },
    tulis: (p) => ({ aktif: p === "YA" }),
  },
  batas_koreksi_ritase: {
    judul: "Batas waktu pengajuan koreksi ritase",
    ringkas: "Berapa hari sejak tanggal ritase, petugas masih boleh mengajukan pembatalan atau perubahan ritase.",
    tertunda: "Q-INC", dipakaiDi: "Pengajuan koreksi ritase (Insentif Driver). Dihitung dari tanggal ritase sampai hari pengajuan (WIB); koreksi yang sudah diajukan tetap bisa diputus.",
    opsi: [
      { nilai: "TANPA_BATAS", label: "Tanpa batas", ket: "Koreksi bisa diajukan kapan saja. Ini perilaku sebelum KTU menetapkan batas." },
      { nilai: "HARI", label: "Dibatasi", ket: "Koreksi ditolak bila umur ritase melewati jumlah hari ini.",
        angka: { label: "Jumlah hari", satuan: "hari", min: 0, max: 366 } },
    ],
    baca: (v) => { const o = objek(v); return o.mode === "TANPA_BATAS" ? "TANPA_BATAS" : o.mode === "HARI" && Number.isInteger(o.hari) ? "HARI" : null; },
    bacaAngka: (v) => { const o = objek(v); return o.mode === "HARI" && Number.isInteger(o.hari) ? (o.hari as number) : null; },
    tulis: (p, n) => (p === "HARI" ? { mode: "HARI", hari: n } : { mode: "TANPA_BATAS" }),
  },
  koreksi_ritase_periode: {
    judul: "Ritase di periode insentif yang sudah ditutup",
    ringkas: "Apakah menutup periode insentif mengunci ritase bertanggal di dalam periode itu.",
    tertunda: "Q-INC", dipakaiDi: "Catat ritase, pengajuan koreksi ritase (tanggal asli dan tanggal tujuan perubahan), dan persetujuan koreksi ritase",
    opsi: [
      { nilai: "TIDAK_DIKAITKAN", label: "Tidak dikaitkan", ket: "Menutup periode hanya menandai statusnya. Ritase di dalamnya tetap bisa dicatat dan dikoreksi (mengikuti batas waktu koreksi)." },
      { nilai: "KUNCI", label: "Terkunci setelah ditutup", ket: "Ritase bertanggal di periode yang sudah ditutup tidak bisa dicatat baru, dikoreksi, atau menjadi tanggal tujuan perubahan. Koreksi yang masih menunggu hanya bisa ditolak." },
    ],
    baca: (v) => { const m = objek(v).mode; return m === "TIDAK_DIKAITKAN" || m === "KUNCI" ? m : null; },
    tulis: (p) => ({ mode: p }),
  },
};

/** Kebijakan yang belum diputuskan KTU dan sengaja TIDAK bisa diatur dari aplikasi. */
export const KEPUTUSAN_TERTUNDA: { kode: string; judul: string; kini: string }[] = [
  { kode: "Q-INV-4", judul: "Label status stok (habis / menipis / waktunya pesan / aman / berlebih)", kini: "Label tidak ditampilkan. Angka saldo dan batas min/ROP/maks tetap terlihat." },
  { kode: "Q-PO-1", judul: "Siapa yang berwenang menyetujui PO, koreksi stok, retur, faktur, nota", kini: "Penyetuju ditentukan lewat Penugasan Persetujuan di Akun & Akses; pembuat tidak boleh menyetujui ajuannya sendiri." },
  { kode: "Q-PO-3", judul: "Aturan PPN", kini: "PPN diisi sesuai dokumen; sistem tidak menghitung pajak." },
  { kode: "Q-ARCH-14", judul: "Barang ditolak/kurang kirim akan dikirim ulang vendor atau tidak", kini: "Sisa PO ditampilkan sebagai rentang; PO ditutup manual." },
  { kode: "Q-DIST-1/2", judul: "Langkah \"Diperiksa\" / \"Diketahui\" pada surat jalan", kini: "Belum diaktifkan." },
  { kode: "Q-DIST-3", judul: "Format nomor dokumen resmi", kini: "Sementara memakai PREFIX-TAHUN-00001." },
  { kode: "Q-EMP-1/3", judul: "Format nomor karyawan dan daftar jabatan resmi", kini: "Diisi bebas sesuai catatan HR." },
  { kode: "Q-ROLE-1", judul: "Daftar peran fungsional final", kini: "Memakai draf peran dari BUSINESS_REQUIREMENTS §9.4." },
  { kode: "Q-ROLE-2", judul: "Cakupan site untuk Manajemen", kini: "Manajemen melihat semua site, baca-saja." },
  { kode: "Q-SEC-3", judul: "Siapa yang boleh mengakses data pribadi karyawan (L4)", kini: "Hanya pemegang izin data pribadi." },
  { kode: "Insentif", judul: "Tarif dan rumus insentif driver", kini: "Perhitungan nilai insentif tidak aktif sampai KTU memvalidasi." },
];

export interface BarisPengaturan {
  kunci: string; judul: string; ringkas: string; tertunda: string; dipakaiDi: string; opsi: Opsi[];
  pilihan: string | null; angka: number | null; status: "DIKONFIRMASI" | "SEMENTARA"; rujukanKeputusan: string | null;
  diubahOleh: string | null; diubahPada: string; versi: string; ada: boolean;
}

/** Admin & Manajemen (baca). Karyawan tidak pernah memegang konfigurasi.lihat. */
export async function daftarPengaturan(k: Ktx) {
  await wajibIzin(k, "konfigurasi.lihat");
  const r = await k.db.query(
    `SELECT s.kunci, s.nilai, s.status, s.rujukan_keputusan, s.diubah_pada, p.nama_tampil AS diubah_oleh,
            (extract(epoch FROM s.diubah_pada) * 1000000)::bigint::text AS versi
     FROM pengaturan s LEFT JOIN pengguna_nama p ON p.id = s.diubah_oleh`);
  const peta = new Map(r.rows.map((x) => [x.kunci as string, x]));
  const pengaturan: BarisPengaturan[] = Object.entries(DEFINISI_PENGATURAN).map(([kunci, d]) => {
    const x = peta.get(kunci);
    return {
      kunci, judul: d.judul, ringkas: d.ringkas, tertunda: d.tertunda, dipakaiDi: d.dipakaiDi, opsi: d.opsi,
      pilihan: x ? d.baca(x.nilai) : null, angka: x && d.bacaAngka ? d.bacaAngka(x.nilai) : null, status: x?.status ?? "SEMENTARA", rujukanKeputusan: x?.rujukan_keputusan ?? null,
      diubahOleh: x?.diubah_oleh ?? null, diubahPada: x?.diubah_pada ?? null, versi: x?.versi ?? "", ada: !!x,
    };
  });
  const arahan = peta.get("arahan_manajemen");
  // Kunci lain di tabel yang tidak dikenal halaman ini: hanya namanya, tidak dapat diubah.
  const lain = [...peta.keys()].filter((kk) => !(kk in DEFINISI_PENGATURAN) && kk !== "arahan_manajemen").sort();
  const riwayat = punya(k.u, "audit.lihat") ? (await cariAudit(k, { modul: "pengaturan" })).baris.slice(0, 10) : [];
  return {
    pengaturan, lain, riwayat, bolehUbah: punya(k.u, "konfigurasi.kelola"), bolehArahan: punya(k.u, "arahan.kelola"),
    arahan: arahan ? { teks: String(objek(arahan.nilai).teks ?? ""), diubahOleh: arahan.diubah_oleh as string | null, diubahPada: arahan.diubah_pada as string } : null,
  };
}

export interface InputPengaturan { pilihan: string; angka?: string | number | null; rujukanKeputusan: string; alasan: string; versi: string; yakin?: boolean }

/**
 * Hanya Admin. Mengubah pengaturan = mencatat keputusan KTU: nilai harus salah satu opsi yang sudah
 * diimplementasikan, dasar keputusan & alasan wajib, dan versi harus sama dengan yang dilihat pengguna
 * (mencegah menimpa perubahan orang lain). Nilai sebelum/sesudah tercatat di jejak audit.
 */
export async function ubahPengaturan(k: Ktx, kunci: string, i: InputPengaturan): Promise<void> {
  await wajibIzin(k, "konfigurasi.kelola");
  const d = DEFINISI_PENGATURAN[kunci];
  if (!d) throw new Salah("Pengaturan ini tidak dapat diubah dari halaman Pengaturan.");
  const pilihan = String(i.pilihan ?? "");
  const opsi = d.opsi.find((o) => o.nilai === pilihan);
  if (!opsi) throw new Salah("Pilihan tidak sah untuk pengaturan ini.");
  let angka: number | null = null;
  if (opsi.angka) {
    const t = String(i.angka ?? "").trim();
    angka = Number(t);
    if (!t || !/^\d+$/.test(t) || angka < opsi.angka.min || angka > opsi.angka.max) {
      throw new Salah(`${opsi.angka.label} harus bilangan bulat ${opsi.angka.min}–${opsi.angka.max} ${opsi.angka.satuan}.`);
    }
  }
  const rujukan = String(i.rujukanKeputusan ?? "").trim();
  if (rujukan.length < 3) throw new Salah("Isi dasar keputusan KTU (mis. nomor memo, notulen rapat, atau surat).");
  if (rujukan.length > 200) throw new Salah("Dasar keputusan terlalu panjang (maks 200 karakter).");
  const alasan = String(i.alasan ?? "").trim();
  if (alasan.length < 10) throw new Salah("Tulis alasan perubahan minimal 10 karakter.");
  if (alasan.length > 1000) throw new Salah("Alasan terlalu panjang (maks 1000 karakter).");
  if (!i.yakin) throw new Salah("Centang konfirmasi bahwa perubahan ini sudah diputuskan KTU.");

  const r = await k.db.query(
    `SELECT nilai, status, rujukan_keputusan, (extract(epoch FROM diubah_pada) * 1000000)::bigint::text AS versi
     FROM pengaturan WHERE kunci = $1 FOR UPDATE`, [kunci]);
  if (!r.rowCount) throw new Salah("Pengaturan ini belum dikonfigurasi di database.");
  const lama = r.rows[0];
  if (lama.versi !== i.versi) throw new Salah("Pengaturan ini baru saja diubah pengguna lain. Muat ulang halaman, periksa nilainya, lalu ulangi.");
  const nilai = d.tulis(pilihan, angka);
  if (kanonik(nilai) === kanonik(lama.nilai) && lama.status === "DIKONFIRMASI" && lama.rujukan_keputusan === rujukan) throw new Salah("Tidak ada perubahan untuk disimpan.");

  await k.db.query(
    `UPDATE pengaturan SET nilai = $2, status = 'DIKONFIRMASI', rujukan_keputusan = $3, diubah_oleh = $4, diubah_pada = clock_timestamp() WHERE kunci = $1`,
    [kunci, JSON.stringify(nilai), rujukan, k.u.id]);
  await catat(k, "pengaturan.ubah", "pengaturan", kunci,
    { nilai, status: "DIKONFIRMASI", rujukan_keputusan: rujukan },
    { nilai: lama.nilai, status: lama.status, rujukan_keputusan: lama.rujukan_keputusan }, alasan);
}

/** Arahan manajemen: bisa diubah Manajemen/Admin yang berwenang. */
export async function ubahArahan(k: Ktx, teks: string): Promise<void> {
  await wajibIzin(k, "arahan.kelola");
  const t = teks.trim();
  if (!t) throw new Salah("Arahan tidak boleh kosong.");
  if (t.length > 4000) throw new Salah("Arahan terlalu panjang (maks 4000 karakter).");
  const r = await k.db.query("SELECT nilai FROM pengaturan WHERE kunci = 'arahan_manajemen' FOR UPDATE");
  await k.db.query("UPDATE pengaturan SET nilai = $1, diubah_oleh = $2, diubah_pada = now() WHERE kunci = 'arahan_manajemen'", [JSON.stringify({ teks: t }), k.u.id]);
  await catat(k, "arahan.ubah", "pengaturan", "arahan_manajemen", { teks: t }, r.rows[0]?.nilai);
}
