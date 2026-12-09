import { Salah } from "../galat";
import { BERISIKO_TINGGI, bolehMemutus, type JenisPersetujuan } from "../izin";
import { AksesDitolak } from "../galat";
import { catat, type Ktx } from "./konteks";

export type Keputusan = "SETUJUI" | "TOLAK";

/**
 * Langkah umum memutus dokumen: kunci baris, pastikan status DIAJUKAN,
 * periksa larangan rangkap (pembuat ≠ penyetuju) dan penugasan, ubah status,
 * catat di jejak persetujuan dan audit.
 */
export async function putuskan(k: Ktx, opts: {
  jenis: JenisPersetujuan; tabel: string; id: string; keputusan: Keputusan; catatan: string | null;
  siteId: string | null; pelaku: string[]; statusSetuju?: string;
}): Promise<void> {
  const { jenis, tabel, id, keputusan } = opts;
  if (keputusan === "TOLAK" && !opts.catatan?.trim()) throw new Salah("Tuliskan alasan penolakan.");
  const cek = bolehMemutus(k.u, jenis, opts.siteId, opts.pelaku);
  if (!cek.ok) throw new AksesDitolak(cek.alasan, `putus.${jenis}`);
  const status = keputusan === "SETUJUI" ? (opts.statusSetuju ?? "DISETUJUI") : "DITOLAK";
  const r = await k.db.query(
    `UPDATE ${tabel} SET status = $2, diputus_oleh = $3, diputus_pada = now(), catatan_putusan = $4
     WHERE id = $1 AND status = 'DIAJUKAN' RETURNING id`, [id, status, k.u.id, opts.catatan?.trim() || null]);
  if (!r.rowCount) throw new Salah("Dokumen ini sudah diputus atau tidak lagi menunggu persetujuan.");
  await k.db.query("INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh, alasan) VALUES ($1,$2,$3,$4,$5)",
    [jenis, id, keputusan, k.u.id, opts.catatan?.trim() || null]);
  await catat(k, `${jenis.toLowerCase()}.${keputusan.toLowerCase()}`, tabel, id,
    { status, risiko: BERISIKO_TINGGI.includes(jenis) ? "TINGGI" : "BIASA" }, { status: "DIAJUKAN" }, opts.catatan);
}

export async function jejakAjukan(k: Ktx, jenis: JenisPersetujuan, id: string) {
  await k.db.query("INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh) VALUES ($1,$2,'AJUKAN',$3)", [jenis, id, k.u.id]);
}
