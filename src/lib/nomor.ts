import "server-only";
import type { Db } from "./db";

/** Nomor dokumen {PREFIX}-{TAHUN}-{00001}. Format resmi KTU TERTUNDA (Q-DIST-3, Q-PO). */
export async function nomorBaru(db: Db, prefix: string, tanggal?: string): Promise<string> {
  const tahun = Number((tanggal ?? new Date().toISOString()).slice(0, 4));
  const r = await db.query(
    `INSERT INTO nomor_urut (jenis, tahun, terakhir) VALUES ($1,$2,1)
     ON CONFLICT (jenis, tahun) DO UPDATE SET terakhir = nomor_urut.terakhir + 1
     RETURNING terakhir`, [prefix, tahun]);
  return `${prefix}-${tahun}-${String(r.rows[0].terakhir).padStart(5, "0")}`;
}
