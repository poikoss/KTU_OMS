import { aksiSimpanVendor } from "@/app/aksi/master";
import { AreaTeks, FormAksi, Isian, TombolKirim } from "@/components/form";

export function FormVendor({ v }: { v?: Record<string, string | null> }) {
  const s = (k: string) => v?.[k] ?? "";
  return (
    <FormAksi aksi={aksiSimpanVendor}>
      {v && <input type="hidden" name="id" value={s("id")} />}
      <Isian label="Nama vendor" name="nama" wajib maxLength={160} defaultValue={s("nama")} petunjuk="Nama yang sama tidak bisa didaftarkan dua kali." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Isian label="Nama kontak / sales" name="kontak" maxLength={200} defaultValue={s("kontak")} />
        <Isian label="Telepon" name="telepon" type="tel" maxLength={40} defaultValue={s("telepon")} />
        <Isian label="Email" name="email" type="email" maxLength={120} defaultValue={s("email")} />
      </div>
      <AreaTeks label="Alamat" name="alamat" maxLength={300} rows={2} defaultValue={s("alamat")} />
      <AreaTeks label="Catatan" name="catatan" maxLength={500} rows={2} defaultValue={s("catatan")} />
      <TombolKirim>{v ? "Simpan perubahan" : "Tambah vendor"}</TombolKirim>
    </FormAksi>
  );
}
