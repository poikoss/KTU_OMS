import type { Db } from "../db";
import type { Meta } from "../audit";
import { audit } from "../audit";
import { AksesDitolak, Salah } from "../galat";
import { bolehDiGudang, bolehDiSite, punya, type Lokasi, type PenggunaAkses } from "../izin";

/** Konteks setiap layanan: siapa pelakunya, koneksi transaksi, dan info permintaan. */
export interface Ktx { u: PenggunaAkses & { loginId: string }; db: Db; meta: Meta }

async function tolak(_k: Ktx, izin: string, detail?: string): Promise<never> {
  throw new AksesDitolak(undefined, detail ? `${izin} ${detail}` : izin);
}

export async function wajibIzin(k: Ktx, izin: string): Promise<void> {
  if (!punya(k.u, izin)) await tolak(k, izin);
}

export async function lokasiGudang(db: Db, gudangId: string): Promise<Lokasi> {
  const r = await db.query("SELECT id, site_id FROM gudang WHERE id = $1 AND aktif", [gudangId]);
  if (!r.rowCount) throw new Salah("Gudang tidak ditemukan atau tidak aktif.");
  return { gudangId: r.rows[0].id, siteId: r.rows[0].site_id };
}

export async function petaGudangSite(db: Db): Promise<Map<string, string>> {
  const r = await db.query("SELECT id, site_id FROM gudang");
  return new Map(r.rows.map((x) => [x.id, x.site_id]));
}

export async function semuaLokasi(db: Db): Promise<Lokasi[]> {
  const r = await db.query("SELECT id, site_id FROM gudang WHERE aktif");
  return r.rows.map((x) => ({ gudangId: x.id, siteId: x.site_id }));
}

export async function wajibIzinGudang(k: Ktx, izin: string, gudangId: string): Promise<Lokasi> {
  const lok = await lokasiGudang(k.db, gudangId);
  if (!bolehDiGudang(k.u, izin, lok)) await tolak(k, izin, `gudang:${gudangId}`);
  return lok;
}

export async function wajibIzinSite(k: Ktx, izin: string, siteId: string): Promise<void> {
  if (!bolehDiSite(k.u, izin, siteId, await petaGudangSite(k.db))) await tolak(k, izin, `site:${siteId}`);
}

export async function catat(k: Ktx, aksi: string, entitas: string, entitasId: string | null, sesudah?: unknown, sebelum?: unknown, alasan?: string | null) {
  await audit(k.db, k.meta, { penggunaId: k.u.id, loginId: k.u.loginId, aksi, entitas, entitasId, sesudah, sebelum, alasan });
}

export const num = (v: unknown) => Number(v);
export function wajibTeks(v: string | null | undefined, label: string, maks = 500): string {
  const s = (v ?? "").trim();
  if (!s) throw new Salah(`${label} wajib diisi.`);
  if (s.length > maks) throw new Salah(`${label} terlalu panjang (maks ${maks} karakter).`);
  return s;
}
export function opsTeks(v: string | null | undefined, maks = 500): string | null {
  const s = (v ?? "").trim();
  if (s.length > maks) throw new Salah(`Isian terlalu panjang (maks ${maks} karakter).`);
  return s || null;
}
export function wajibTanggal(v: string | null | undefined, label = "Tanggal"): string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw new Salah(`${label} belum diisi dengan benar.`);
  return v;
}
export function wajibPositif(v: unknown, label: string): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Salah(`${label} harus lebih dari 0.`);
  if (Math.round(n * 1000) !== n * 1000) throw new Salah(`${label}: maksimal 3 angka di belakang koma.`);
  return n;
}
export function wajibNonNegatif(v: unknown, label: string): number {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new Salah(`${label} tidak boleh negatif.`);
  return n;
}
