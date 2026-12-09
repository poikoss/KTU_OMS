import { tx } from "../db";
import { audit, type Meta } from "../audit";
import { AksesDitolak } from "../galat";
import type { Ktx } from "./konteks";

/**
 * Menjalankan satu layanan dalam satu transaksi. Bila akses ditolak, transaksi
 * dibatalkan dan penolakan dicatat di audit lewat transaksi terpisah.
 */
export async function jalankan<T>(u: Ktx["u"], meta: Meta, fn: (k: Ktx) => Promise<T>): Promise<T> {
  try {
    return await tx(u.id, (db) => fn({ u, db, meta }));
  } catch (e) {
    if (e instanceof AksesDitolak) {
      await tx(u.id, (db) => audit(db, meta, {
        penggunaId: u.id, loginId: u.loginId, aksi: "akses.ditolak", entitas: e.konteks, hasil: "DITOLAK", alasan: e.message,
      })).catch(() => {});
    }
    throw e;
  }
}
