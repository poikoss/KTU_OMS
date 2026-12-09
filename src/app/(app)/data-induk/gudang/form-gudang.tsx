import { aksiSimpanGudang } from "@/app/aksi/master";
import { FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";

export function FormGudang({ g, site, siteAwal, siteTerkunci }: { g?: Record<string, string>; site: { id: string; nama: string }[]; siteAwal?: string; siteTerkunci?: boolean }) {
  return (
    <FormAksi aksi={aksiSimpanGudang}>
      {g && <input type="hidden" name="id" value={g.id} />}
      {g ? <p className="text-sm text-gray-600">Kode <span className="font-mono font-semibold text-primary">{g.kode}</span> permanen.</p>
        : <Isian label="Kode" name="kode" wajib maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" petunjuk="mis. GDG-UTARA. Tidak bisa diubah setelah disimpan." />}
      <Isian label="Nama gudang" name="nama" wajib maxLength={120} defaultValue={g?.nama ?? ""} />
      <Pilihan label="Site" name="siteId" wajib opsi={site.map((s) => ({ nilai: s.id, label: s.nama }))} defaultValue={g?.site_id ?? siteAwal ?? ""} disabled={siteTerkunci}
        petunjuk={siteTerkunci ? "Terkunci: gudang ini sudah punya riwayat stok, penerimaan, atau penugasan peran." : undefined} />
      {siteTerkunci && <input type="hidden" name="siteId" value={g?.site_id} />}
      <TombolKirim>{g ? "Simpan perubahan" : "Tambah gudang"}</TombolKirim>
    </FormAksi>
  );
}
