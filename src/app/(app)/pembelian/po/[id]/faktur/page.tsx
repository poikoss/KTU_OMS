import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { angka, hariIni, rupiah } from "@/lib/format";
import { aksiCatatFaktur } from "@/app/aksi/pembelian";
import { FormAksi, Isian, TombolKirim, GAYA_PANAH, kelasIsian, kelasPilihan } from "@/components/form";
import { BilahAksi, Info, JudulHalaman, Kartu, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Catat Faktur" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function Faktur({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d: po } = await muat("faktur.buat", (k) => detailPO(k, id) as Promise<R | null>);
  if (!po) notFound();
  const rev = po.revisi_berlaku ?? 0;
  return (
    <>
      <JudulHalaman judul="Catat Faktur Vendor" sub={`${po.nomor} · ${po.vendor ?? ""}`} kembali={{ href: `/pembelian/po/${id}`, label: po.nomor }} />
      <FormAksi jagaPerubahan aksi={aksiCatatFaktur}>
        <input type="hidden" name="poId" value={id} />
        <Info>Salin persis dari faktur vendor. Harga faktur boleh berbeda dari PO; perbedaan akan ditandai, bukan ditolak. Faktur baru berlaku setelah disetujui orang lain.</Info>
        <Kartu judul="Dokumen faktur">
          <div className="grid gap-4 sm:grid-cols-2">
            <Isian label="Nomor faktur vendor" name="nomorFakturVendor" wajib />
            <Isian label="Tanggal faktur" name="tanggalFaktur" type="date" wajib defaultValue={hariIni()} />
          </div>
        </Kartu>
        <Kartu judul="Baris faktur">
          <p className="mb-3 text-sm text-gray-500">Isi hanya baris yang ditagih di faktur ini. Kosongkan jumlah untuk baris yang tidak ditagih.</p>
          <ul className="space-y-3">{(po.baris as R[]).map((b) => {
            const v = (b.versi as R[]).find((x) => x.revisi_no === rev); const p = b.posisi as R;
            return (
              <li key={b.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <p className="font-medium">{b.deskripsi}</p>
                <p className="text-xs text-gray-500">PO {angka(v?.qty)} {b.satuan} × {rupiah(v?.harga_satuan)} · diterima baik {angka(p?.baik)} · sudah ditagih {angka(p?.ditagih)}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label><span className="mb-1 block text-xs text-gray-500">Jumlah ditagih</span><input name={`qty.${b.id}`} type="number" step="any" min="0" inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Harga satuan faktur</span><input name={`harga.${b.id}`} type="number" step="any" min="0" inputMode="decimal" defaultValue={v?.harga_satuan ? Number(v.harga_satuan) : undefined} className={`${kelasIsian} angka`} /></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Diskon</span><select name={`diskonBentuk.${b.id}`} className={kelasPilihan} style={GAYA_PANAH}><option value="">Tanpa</option><option value="PERSEN">%</option><option value="NOMINAL">Rp</option></select></label>
                  <label><span className="mb-1 block text-xs text-gray-500">Nilai diskon</span><input name={`diskonNilai.${b.id}`} type="number" step="any" min="0" inputMode="decimal" className={`${kelasIsian} angka`} /></label>
                </div>
              </li>
            );
          })}</ul>
        </Kartu>
        <Kartu judul="Potongan, pajak, dan biaya">
          <div className="space-y-4">
            <Tertunda kode="Q-PO-3">Isi PPN persis seperti di faktur. Sistem tidak menghitung pajak.</Tertunda>
            <div className="grid gap-4 sm:grid-cols-2">
              <Isian label="Diskon dokumen (Rp)" name="diskonDokumen" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="PPN sesuai faktur (Rp)" name="ppnNilai" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="Biaya tambahan (Rp)" name="biayaTambahan" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="Keterangan biaya" name="biayaKeterangan" />
              <Isian label="Total tertulis di faktur (Rp)" name="totalTertulis" type="number" step="any" inputMode="decimal" />
            </div>
          </div>
        </Kartu>
        <BilahAksi><TombolLink href={`/pembelian/po/${id}`} gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Simpan faktur</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
