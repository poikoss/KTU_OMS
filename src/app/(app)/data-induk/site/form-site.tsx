import { aksiSimpanSite } from "@/app/aksi/master";
import { FormAksi, Isian, TombolKirim } from "@/components/form";

export function FormSite({ s }: { s?: Record<string, string> }) {
  return (
    <FormAksi aksi={aksiSimpanSite}>
      {s && <input type="hidden" name="id" value={s.id} />}
      {s ? <p className="text-sm text-gray-600">Kode <span className="font-mono font-semibold text-primary">{s.kode}</span> permanen.</p>
        : <Isian label="Kode" name="kode" wajib maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" petunjuk="Huruf/angka tanpa spasi, mis. UTARA. Tidak bisa diubah setelah disimpan." />}
      <Isian label="Nama site" name="nama" wajib maxLength={120} defaultValue={s?.nama ?? ""} />
      <TombolKirim>{s ? "Simpan perubahan" : "Tambah site"}</TombolKirim>
    </FormAksi>
  );
}
