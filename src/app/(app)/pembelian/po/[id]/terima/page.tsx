import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { gudangUntuk } from "@/lib/services/master";
import { nilaiPengaturan } from "@/lib/services/pengaturan";
import { angka, hariIni } from "@/lib/format";
import { aksiTerima } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim, kelasIsian } from "@/components/form";
import { BilahAksi, Info, JudulHalaman, Kartu, Kosong, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Terima Barang" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function Terima({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d } = await muat("penerimaan.buat", async (k) => {
    const po = (await detailPO(k, id)) as R | null;
    return { po, gudang: po ? (await gudangUntuk(k, "penerimaan.buat")).filter((g) => g.site_id === po.site_tujuan_id) : [], masukStok: await nilaiPengaturan(k.db, "penerimaan_po_masuk_stok") as { aktif?: boolean } };
  });
  const po = d.po;
  if (!po) notFound();
  const rev = po.revisi_berlaku ?? 0;
  return (
    <>
      <JudulHalaman judul="Terima Barang" sub={`${po.nomor} → ${po.site}`} kembali={{ href: `/pembelian/po/${id}`, label: po.nomor }} />
      {po.status !== "TERBIT" ? <Kosong judul="PO ini belum terbit atau sudah ditutup" /> : !d.gudang.length ? <Kosong judul="Anda tidak ditugaskan di gudang site tujuan PO ini" /> : (
        <FormAksi jagaPerubahan aksi={aksiTerima} konfirmasi="Simpan penerimaan? Catatan ini permanen.">
          <input type="hidden" name="poId" value={id} />
          {!d.masukStok?.aktif && <Tertunda kode="Q-PO-5">Penerimaan dicatat di PO, tetapi <b>belum menambah stok gudang</b> sampai KTU memutuskan aturannya.</Tertunda>}
          <Info>Hitung barang yang benar-benar datang. Isi jumlah <b>baik</b> dan <b>ditolak</b> (rusak/salah). Bila lebih dari pesanan atau kurang dari surat jalan vendor, sistem akan menandainya untuk ditinjau.</Info>
          <Kartu judul="Dokumen">
            <div className="grid gap-4 sm:grid-cols-3">
              <Pilihan label="Gudang penerima" name="gudangId" wajib opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} defaultValue={po.gudang_tujuan_id ?? undefined} kosong={d.gudang.length > 1 ? "— Pilih —" : null} />
              <Isian label="Tanggal datang" name="tanggal" type="date" wajib defaultValue={hariIni()} max={hariIni()} />
              <Isian label="No. surat jalan vendor" name="noSjVendor" />
            </div>
          </Kartu>
          <Kartu judul="Barang datang">
            <ul className="space-y-3">{(po.baris as R[]).map((b) => {
              const v = (b.versi as R[]).find((x) => x.revisi_no === rev); const p = b.posisi as R;
              return (
                <li key={b.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                  <p className="font-medium">{b.deskripsi}</p>
                  <p className="text-xs text-gray-500">Dipesan {angka(v?.qty)} {b.satuan} · sudah baik {angka(p?.baik)} · sisa {p?.sisaMin === p?.sisaMax ? angka(p?.sisaMax) : `${angka(p?.sisaMin)}–${angka(p?.sisaMax)}`}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[["sj", "Menurut SJ vendor"], ["baik", "Baik"], ["tolak", "Ditolak"]].map(([n, l]) => (
                      <label key={n}><span className="mb-1 block text-xs text-gray-500">{l}</span><input name={`${n}.${b.id}`} type="number" step="any" min="0" inputMode="decimal" className={`${kelasIsian} angka`} placeholder="0" /></label>
                    ))}
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input name={`alasanTolak.${b.id}`} className={kelasIsian} placeholder="Alasan ditolak (wajib bila ada yang ditolak)" aria-label="Alasan ditolak" />
                    <input name={`kondisi.${b.id}`} className={kelasIsian} placeholder="Catatan kondisi (boleh kosong)" aria-label="Catatan kondisi" />
                  </div>
                </li>
              );
            })}</ul>
          </Kartu>
          <AreaTeks label="Catatan penerimaan" name="catatan" rows={2} />
          <BilahAksi><TombolLink href={`/pembelian/po/${id}`} gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Simpan penerimaan</TombolKirim></BilahAksi>
        </FormAksi>
      )}
    </>
  );
}
