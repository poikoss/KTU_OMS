import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { angka, hariIni } from "@/lib/format";
import { aksiAjukanRetur } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, TombolKirim, kelasIsian } from "@/components/form";
import { BilahAksi, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Ajukan Retur" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function Retur({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ penerimaan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { d: po } = await muat("penerimaan.buat", (k) => detailPO(k, id) as Promise<R | null>);
  const pn = (po?.penerimaan as R[] | undefined)?.find((p) => p.id === sp.penerimaan);
  if (!po || !pn) notFound();
  return (
    <>
      <JudulHalaman judul="Ajukan Retur ke Vendor" sub={`Dari penerimaan ${pn.nomor}`} kembali={{ href: `/pembelian/po/${id}`, label: po.nomor }} />
      <FormAksi jagaPerubahan aksi={aksiAjukanRetur}>
        <input type="hidden" name="poId" value={id} /><input type="hidden" name="penerimaanId" value={pn.id} />
        <Kartu judul="Retur">
          <div className="grid gap-4 sm:grid-cols-2"><Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} /></div>
          <div className="mt-4"><AreaTeks label="Alasan retur" name="alasan" wajib rows={2} /></div>
        </Kartu>
        <Kartu judul="Barang dikembalikan">
          <ul className="space-y-3">{(pn.baris as R[]).filter((x) => Number(x.qty_baik) > 0).map((x) => {
            const b = (po.baris as R[]).find((y) => y.id === x.po_baris_id);
            return <li key={x.id} className="grid grid-cols-[1fr_8rem] items-end gap-3"><div><p className="font-medium">{b?.deskripsi}</p><p className="text-xs text-gray-500">Diterima baik {angka(x.qty_baik)} {b?.satuan}</p></div>
              <input name={`qty.${x.id}`} type="number" step="any" min="0" max={Number(x.qty_baik)} inputMode="decimal" placeholder="0" aria-label="Jumlah retur" className={`${kelasIsian} angka`} /></li>;
          })}</ul>
        </Kartu>
        <BilahAksi><TombolLink href={`/pembelian/po/${id}`} gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Ajukan retur</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
