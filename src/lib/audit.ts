import "server-only";
import type { Db } from "./db";

export interface Meta { ip: string | null; ua: string | null }
export interface CatatanAudit {
  penggunaId: string | null; loginId?: string | null;
  aksi: string; entitas?: string; entitasId?: string | null;
  hasil?: "BERHASIL" | "DITOLAK" | "GAGAL";
  sebelum?: unknown; sesudah?: unknown; alasan?: string | null;
}

// Kunci yang tidak boleh pernah masuk ke log.
const RAHASIA = /pass|secret|token|hash|mfa_secret|kode/i;
function bersihkan(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(bersihkan);
  if (typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => [k, RAHASIA.test(k) ? "[disembunyikan]" : bersihkan(x)]));
  }
  return v;
}

/**
 * Menulis catatan audit di transaksi yang sama dengan aksinya: bila audit gagal,
 * aksi ikut batal (arsitektur §10.4). Catatan tidak bisa diubah/dihapus lewat aplikasi.
 */
export async function audit(db: Db, meta: Meta, c: CatatanAudit): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (pengguna_id, login_id, aksi, entitas, entitas_id, hasil, sebelum, sesudah, alasan, ip, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [c.penggunaId, c.loginId ?? null, c.aksi, c.entitas ?? null, c.entitasId ?? null, c.hasil ?? "BERHASIL",
      c.sebelum === undefined ? null : JSON.stringify(bersihkan(c.sebelum)),
      c.sesudah === undefined ? null : JSON.stringify(bersihkan(c.sesudah)),
      c.alasan ?? null, meta.ip, meta.ua?.slice(0, 300) ?? null],
  );
}
