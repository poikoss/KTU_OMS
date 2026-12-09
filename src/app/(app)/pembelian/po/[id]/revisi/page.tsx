import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { angka } from "@/lib/format";
import { aksiRevisiPO } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, TombolKirim, GAYA_PANAH, kelasIsian, kelasPilihan } from "@/components/form";
import { BilahAksi, Info, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Revisi PO" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function Revisi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d: po } = await muat("po.buat", (k) => detailPO(k, id) as Promise<R | null>);
  if (!po) notFound();
  const rev = po.revisi_berlaku ?? 0;
  const ini = (po.revisi as R[]).find((r) => r.revisi_no === rev) ?? {};
  const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
  return (
    <>
      <JudulHalaman judul={`Revisi ${po.nomor}`} sub={`Membuat revisi ${(po.revisi as R[]).length}. Versi lama tetap tersimpan dan berlaku sampai revisi disetujui.`} kembali={{ href: `/pembelian/po/${id}`, label: po.nomor }} />
      <FormAksi jagaPerubahan aksi={aksiRevisiPO}>
        <input type="hidden" name="poId" value={id} />
        <Info>Jumlah tidak boleh lebih kecil dari barang yang sudah diterima baik. Untuk menghapus baris, isi jumlah 0.</Info>
        <AreaTeks label="Alasan revisi" name="alasan" wajib rows={2} />
        <Kartu judul="Baris">
          <ul className="space-y-3">{(po.baris as R[]).map((b) => {
            const v = (b.versi as R[]).find((x) => x.revisi_no === rev) ?? {};
            return (
              <li key={b.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <p className="font-medium">{b.deskripsi}</p>
                <p className="text-xs text-gray-500">Sudah diterima baik: {angka(b.posisi?.baik)} {b.satuan}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label><span className="mb-1 block text-xs text-gray-500">Jumlah ({b.satuan})</span><input name={`qty.${b.id}`} type="number" step="any" min="0" defaultValue={num(v.qty)} required inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Harga satuan</span><input name={`harga.${b.id}`} type="number" step="any" min="0" defaultValue={num(v.harga_satuan)} required inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Diskon</span><select name={`diskonBentuk.${b.id}`} defaultValue={v.diskon_bentuk ?? ""} className={kelasPilihan} style={GAYA_PANAH}><option value="">Tanpa</option><option value="PERSEN">%</option><option value="NOMINAL">Rp</option></select></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Nilai diskon</span><input name={`diskonNilai.${b.id}`} type="number" step="any" min="0" defaultValue={num(v.diskon_nilai)} inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                </div>
              </li>
            );
          })}</ul>
        </Kartu>
        <Kartu judul="Dokumen">
          <div className="grid gap-4 sm:grid-cols-2">
            <Isian label="Diskon dokumen (Rp)" name="diskonDokumen" type="number" step="any" min="0" defaultValue={num(ini.diskon_dokumen)} />
            <Isian label="PPN sesuai dokumen (Rp)" name="ppnNilai" type="number" step="any" min="0" defaultValue={num(ini.ppn_nilai)} />
            <Isian label="Keterangan PPN" name="ppnKeterangan" defaultValue={ini.ppn_keterangan ?? ""} />
            <Isian label="Biaya tambahan (Rp)" name="biayaTambahan" type="number" step="any" min="0" defaultValue={num(ini.biaya_tambahan)} />
            <Isian label="Keterangan biaya" name="biayaKeterangan" defaultValue={ini.biaya_keterangan ?? ""} />
            <Isian label="Total tertulis (Rp)" name="totalTertulis" type="number" step="any" />
          </div>
        </Kartu>
        <BilahAksi><TombolLink href={`/pembelian/po/${id}`} gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Ajukan revisi</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
