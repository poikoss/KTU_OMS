import { Client } from "pg";
import { ENV } from "../e2e/bantu";
const C: [string, string][] = [
  ["saldo stok negatif (barang×gudang)", "SELECT count(*) FROM (SELECT gudang_id, barang_id, sum(qty) s FROM stok_mutasi GROUP BY 1,2 HAVING sum(qty) < 0) x"],
  ["mutasi qty 0", "SELECT count(*) FROM stok_mutasi WHERE qty = 0"],
  ["pembalikan ganda atas mutasi yang sama", "SELECT count(*) FROM (SELECT membalik_id FROM stok_mutasi WHERE membalik_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) x"],
  ["pembalikan tidak menetralkan qty asli", "SELECT count(*) FROM stok_mutasi b JOIN stok_mutasi a ON a.id = b.membalik_id WHERE a.qty + b.qty <> 0"],
  ["surat jalan dikirim tanpa mutasi keluar", "SELECT count(*) FROM surat_jalan sj WHERE sj.status IN ('DIKIRIM','DITERIMA','SELESAI') AND NOT EXISTS (SELECT 1 FROM stok_mutasi m WHERE m.ref_id = sj.id)"],
  ["PO baris: diterima > dipesan", "SELECT count(*) FROM po_baris b WHERE (SELECT coalesce(sum(pb.qty_datang),0) FROM penerimaan_baris pb WHERE pb.po_baris_id = b.id) > (SELECT max(r.qty) FROM po_baris_revisi r WHERE r.po_baris_id = b.id)"],
  ["dokumen diputus tanpa pemutus/waktu", "SELECT (SELECT count(*) FROM pr WHERE status IN ('DISETUJUI','DITOLAK') AND (diputus_oleh IS NULL OR diputus_pada IS NULL)) + (SELECT count(*) FROM koreksi_stok WHERE status IN ('DISETUJUI','DITOLAK') AND diputus_oleh IS NULL) + (SELECT count(*) FROM koreksi_ritase WHERE status <> 'DIAJUKAN' AND diputus_oleh IS NULL) + (SELECT count(*) FROM penutupan_periode WHERE status <> 'DIAJUKAN' AND diputus_oleh IS NULL)"],
  ["pemutus = pembuat (pelanggaran maker-checker)", "SELECT (SELECT count(*) FROM pr WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM koreksi_stok WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM retur WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM faktur WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM nota WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM aturan_versi WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM koreksi_ritase WHERE diputus_oleh = dibuat_oleh) + (SELECT count(*) FROM penutupan_periode WHERE diputus_oleh = dibuat_oleh)"],
  ["keputusan tanpa jejak persetujuan", "SELECT count(*) FROM koreksi_ritase x WHERE x.status <> 'DIAJUKAN' AND NOT EXISTS (SELECT 1 FROM persetujuan p WHERE p.dokumen_id = x.id AND p.aksi IN ('SETUJUI','TOLAK'))"],
  ["ritase dengan >1 koreksi aktif", "SELECT count(*) FROM (SELECT ritase_id FROM koreksi_ritase WHERE status IN ('DIAJUKAN','DISETUJUI') GROUP BY 1 HAVING count(*) > 1) x"],
  ["koreksi UBAH disetujui tanpa pengganti", "SELECT count(*) FROM koreksi_ritase x WHERE x.jenis = 'UBAH' AND x.status = 'DISETUJUI' AND NOT EXISTS (SELECT 1 FROM ritase r WHERE r.koreksi_id = x.id)"],
  ["periode DITUTUP tanpa penutupan disetujui", "SELECT count(*) FROM insentif_periode p WHERE p.status = 'DITUTUP' AND NOT EXISTS (SELECT 1 FROM penutupan_periode t WHERE t.id = p.penutupan_id AND t.status = 'DISETUJUI')"],
  ["periode tumpang tindih", "SELECT count(*) FROM insentif_periode a JOIN insentif_periode b ON a.id < b.id AND daterange(a.mulai,a.selesai,'[]') && daterange(b.mulai,b.selesai,'[]')"],
  ["pengguna aktif ADMIN/MANAJEMEN tanpa MFA aktif", "SELECT count(*) FROM pengguna WHERE aktif AND peran_dasar IN ('ADMIN','MANAJEMEN') AND NOT mfa_aktif"],
  ["audit berisi kata password/secret di nilai", "SELECT count(*) FROM audit_log WHERE (sesudah::text ~* '\"(password|kata_sandi|secret|mfa_secret|token)\"\\s*:\\s*\"[^\"*]{6,}') OR (sebelum::text ~* '\"(password|kata_sandi|secret|mfa_secret|token)\"\\s*:\\s*\"[^\"*]{6,}')"],
  ["penugasan untuk diri sendiri oleh diri sendiri", "SELECT count(*) FROM penugasan_persetujuan WHERE pengguna_id = dibuat_oleh"],
  ["impor batch DIIMPOR dengan baris valid belum diterapkan", "SELECT count(*) FROM impor_batch b WHERE b.status = 'DIIMPOR' AND EXISTS (SELECT 1 FROM impor_baris x WHERE x.batch_id = b.id AND x.status = 'VALID')"],
];
(async () => {
  const db = new Client({ host: "127.0.0.1", port: Number(ENV.PG_PORT), user: "ktu_owner", password: ENV.KTU_OWNER_PASSWORD, database: process.env.DBN ?? "ktu_oms" });
  await db.connect();
  for (const [n, q] of C) {
    try { const v = Number(Object.values((await db.query(q)).rows[0])[0]); console.log(`${v === 0 ? "LULUS" : "TEMUAN"} ${n}: ${v}`); }
    catch (e) { console.log(`GALAT ${n}: ${(e as Error).message}`); }
  }
  await db.end();
})();
