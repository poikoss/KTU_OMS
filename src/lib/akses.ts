import type { Db } from "./db";
import type { Grant, Penugasan, Peran } from "./izin";

/** Memuat izin & penugasan pengguna dari database. */
export async function muatAkses(db: Db, id: string, peran: Peran): Promise<{ grants: Grant[]; penugasan: Penugasan[] }> {
  const grants: Grant[] = [];
  if (peran === "KARYAWAN") {
    const r = await db.query(
      `SELECT pf.izin, pp.site_id, pp.gudang_id FROM pengguna_peran pp
       JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif WHERE pp.pengguna_id = $1`, [id]);
    for (const row of r.rows) for (const izin of row.izin as string[]) grants.push({ izin, siteId: row.site_id, gudangId: row.gudang_id });
  }
  const p = await db.query(`SELECT jenis_dokumen, site_id FROM penugasan_persetujuan WHERE pengguna_id = $1`, [id]);
  return { grants, penugasan: p.rows.map((x) => ({ jenis: x.jenis_dokumen, siteId: x.site_id })) };
}
