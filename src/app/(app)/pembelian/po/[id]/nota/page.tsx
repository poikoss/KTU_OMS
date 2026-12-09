import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { angka, hariIni, rupiah } from "@/lib/format";
import { aksiCatatNota } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim, kelasIsian } from "@/components/form";
import { BilahAksi, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Catat Nota" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function Nota({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ faktur?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { d: po } = await muat("faktur.buat", (k) => detailPO(k, id) as Promise<R | null>);
  const f = (po?.faktur as R[] | undefined)?.find((x) => x.id === sp.faktur);
  if (!po || !f) notFound();
  return (
    <>
      <JudulHalaman judul="Catat Nota Kredit / Debit" sub={`Merujuk faktur ${f.nomor} (No. vendor ${f.nomor_faktur_vendor})`} kembali={{ href: `/pembelian/po/${id}`, label: po.nomor }} />
      <FormAksi jagaPerubahan aksi={aksiCatatNota}>
        <input type="hidden" name="poId" value={id} /><input type="hidden" name="fakturId" value={f.id} />
        <Kartu judul="Nota">
          <div className="grid gap-4 sm:grid-cols-3">
            <Pilihan label="Jenis" name="jenis" wajib kosong={null} opsi={[{ nilai: "KREDIT", label: "Nota kredit (mengurangi tagihan)" }, { nilai: "DEBIT", label: "Nota debit (menambah tagihan)" }]} />
            <Isian label="Nomor dari vendor" name="nomorVendor" />
            <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} />
          </div>
          <div className="mt-4"><AreaTeks label="Alasan" name="alasan" wajib rows={2} placeholder="mis. retur barang rusak, koreksi harga" /></div>
        </Kartu>
        <Kartu judul="Nilai per baris faktur">
          <ul className="space-y-3">{(f.baris as R[]).map((x) => {
            const b = (po.baris as R[]).find((y) => y.id === x.po_baris_id);
            return <li key={x.id} className="rounded-2xl border border-gray-200 bg-white p-4"><p className="font-medium">{b?.deskripsi}</p><p className="text-xs text-gray-500">Faktur: {angka(x.qty)} × {rupiah(x.harga_satuan)}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label><span className="mb-1 block text-xs text-gray-500">Jumlah barang (boleh 0)</span><input name={`qty.${x.id}`} type="number" step="any" min="0" inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                <label><span className="mb-1 block text-xs text-gray-500">Nilai (Rp)</span><input name={`nilai.${x.id}`} type="number" step="any" min="0" inputMode="decimal" className={`${kelasIsian} angka`} /></label>
              </div></li>;
          })}</ul>
        </Kartu>
        <BilahAksi><TombolLink href={`/pembelian/po/${id}`} gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Simpan nota</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
