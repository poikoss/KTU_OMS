import "server-only";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { tx } from "./db";
import { metaPermintaan, wajibMasuk, type AuthUser } from "./auth";
import { AksesDitolak, Salah, pesanUntukPengguna } from "./galat";
import { jalankan } from "./services/jalankan";
import type { Ktx } from "./services/konteks";

/** Untuk halaman: pastikan masuk + izin, lalu jalankan kueri dalam transaksi ber-RLS. */
export async function muat<T>(izin: string | undefined, fn: (k: Ktx) => Promise<T>): Promise<{ u: AuthUser; d: T }> {
  const u = await wajibMasuk(izin);
  try {
    return { u, d: await jalankan(u, await metaPermintaan(), fn) };
  } catch (e) {
    if (e instanceof AksesDitolak) redirect("/tidak-diizinkan");
    // ID di URL yang bukan UUID (mis. /karyawan/abc): PostgreSQL menolaknya (22P02). Itu "tidak ditemukan", bukan galat server.
    if (bukanUuid(e)) notFound();
    throw e;
  }
}

function bukanUuid(e: unknown): boolean {
  const x = e as { code?: string; message?: string } | null;
  return x?.code === "22P02" && /uuid/i.test(x.message ?? "");
}

export const NAMA_KUNCI_FORM = "_kunci";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Mengklaim token formulir di dalam transaksi aksi. Kiriman kedua dengan token yang sama
 * (klik ganda, Enter berulang, kirim ulang jaringan) ditolak; bila kiriman pertama masih
 * berjalan, kiriman kedua menunggu lalu ditolak. Bila aksi gagal, klaim ikut dibatalkan.
 */
export async function klaimKunci(k: Ktx, kunci: string | null): Promise<void> {
  if (!kunci) return;
  if (!UUID.test(kunci)) throw new Salah("Formulir tidak sah. Muat ulang halaman lalu coba lagi.");
  const r = await k.db.query("INSERT INTO kunci_aksi (kunci, pengguna_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [kunci, k.u.id]);
  if (!r.rowCount) throw new Salah("Formulir ini sudah dikirim dan diproses. Periksa daftarnya sebelum mengirim lagi agar tidak tercatat dua kali.");
}

export type HasilAksi<T> = { ok: true; nilai: T } | { ok: false; error: string };

/** Untuk server action: pastikan masuk, jalankan layanan, ubah kesalahan jadi pesan yang aman. */
export async function lakukan<T>(fn: (k: Ktx) => Promise<T>): Promise<HasilAksi<T>> {
  const u = await wajibMasuk();
  try {
    return { ok: true, nilai: await jalankan(u, await metaPermintaan(), fn) };
  } catch (e) {
    return { ok: false, error: pesanUntukPengguna(e) };
  }
}

/** Mengurai daftar baris JSON dari BarisEditor dengan aman. */
export function uraiBaris(v: FormDataEntryValue | null): Record<string, unknown>[] {
  try {
    const x = JSON.parse(String(v ?? "[]"));
    return Array.isArray(x) ? x.slice(0, 200).filter((r) => r && typeof r === "object") : [];
  } catch { return []; }
}

export const teks = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === null ? null : String(v).trim() || null;
};
export const angkaFd = (fd: FormData, k: string) => {
  const v = teks(fd, k);
  return v === null ? 0 : Number(v.replace(",", "."));
};
export const angkaAtauNull = (fd: FormData, k: string) => {
  const v = teks(fd, k);
  return v === null ? null : Number(v.replace(",", "."));
};

/**
 * Pembersihan berkala token formulir yang kedaluwarsa (> 7 hari, ditetapkan di fungsi database).
 * Dipicu oleh kiriman formulir, paling sering sekali per jam per proses server, dan dijalankan
 * setelah jawaban terkirim sehingga tidak memperlambat pengguna. Kegagalan hanya dicatat di log server.
 */
const JEDA_BERSIH_MS = 60 * 60 * 1000;
let terakhirBersih = 0;
function bersihkanBerkala(): void {
  if (Date.now() - terakhirBersih < JEDA_BERSIH_MS) return;
  terakhirBersih = Date.now();
  after(() => tx(null, (db) => db.query("SELECT bersihkan_kunci_aksi()"))
    .then(() => undefined)
    .catch((e) => console.error("Pembersihan kunci_aksi gagal:", (e as Error).message)));
}

/** Seperti `lakukan`, untuk aksi dari formulir: token kirim-sekali formulir diklaim di transaksi yang sama. */
export async function lakukanForm<T>(fd: FormData, fn: (k: Ktx) => Promise<T>): Promise<HasilAksi<T>> {
  const v = fd.get(NAMA_KUNCI_FORM);
  const kunci = typeof v === "string" && v ? v : null;
  const hasil = await lakukan(async (k) => { await klaimKunci(k, kunci); return fn(k); });
  bersihkanBerkala();
  return hasil;
}
