import { aksiSimpanBarang } from "@/app/aksi/master";
import { FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { Tertunda } from "@/components/ui";

type R = Record<string, string | null | boolean>;
type Opsi = { id: string; kode?: string; nama: string }[];
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function FormBarang({ b, satuan, kategori, satuanTerkunci }: { b?: R; satuan: Opsi; kategori: Opsi; satuanTerkunci?: boolean }) {
  return (
    <FormAksi aksi={aksiSimpanBarang}>
      {b && <input type="hidden" name="id" value={s(b.id)} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Isian label="Nama barang" name="nama" wajib maxLength={200} defaultValue={s(b?.nama)} /></div>
        <Isian label="Part number" name="partNumber" maxLength={100} defaultValue={s(b?.part_number)} />
        <Isian label="Merk" name="merk" maxLength={80} defaultValue={s(b?.merk)} />
        <Pilihan label="Satuan" name="satuanId" wajib opsi={satuan.map((o) => ({ nilai: o.id, label: `${o.kode} — ${o.nama}` }))} defaultValue={s(b?.satuan_id)}
          disabled={satuanTerkunci} petunjuk={satuanTerkunci ? "Terkunci: barang ini sudah dipakai di transaksi." : undefined} />
        {satuanTerkunci && <input type="hidden" name="satuanId" value={s(b?.satuan_id)} />}
        <Pilihan label="Kategori" name="kategoriId" opsi={kategori.map((o) => ({ nilai: o.id, label: o.nama }))} defaultValue={s(b?.kategori_id)} kosong="— Tanpa kategori —" />
        <Isian label="Posisi rak" name="posisiRak" maxLength={40} defaultValue={s(b?.posisi_rak)} placeholder="mis. R-2-05" />
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-primary">Batas stok</legend>
        <Tertunda kode="Q-INV-4">Batas boleh dicatat, tetapi label status stok (menipis / waktunya pesan) belum dipakai sampai aturannya dikonfirmasi.</Tertunda>
        <div className="grid gap-4 sm:grid-cols-3">
          <Isian label="Minimum" name="batasMin" type="number" min={0} step="any" inputMode="decimal" defaultValue={s(b?.batas_min)} />
          <Isian label="Pesan ulang (ROP)" name="batasRop" type="number" min={0} step="any" inputMode="decimal" defaultValue={s(b?.batas_rop)} />
          <Isian label="Maksimum" name="batasMax" type="number" min={0} step="any" inputMode="decimal" defaultValue={s(b?.batas_max)} />
        </div>
      </fieldset>
      <TombolKirim>{b ? "Simpan perubahan" : "Tambah barang"}</TombolKirim>
    </FormAksi>
  );
}
