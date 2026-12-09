import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailSJ } from "@/lib/services/distribusi";
import { bolehDiGudang, bolehDiSite } from "@/lib/izin";
import { petaGudangSite } from "@/lib/services/konteks";
import { angka, tanggal, waktu } from "@/lib/format";
import { aksiBatalSJ, aksiKirimSJ, aksiTerimaSJ } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, TombolKirim, kelasIsian } from "@/components/form";
import { Info, JudulHalaman, Kartu, Lencana, Linimasa, Rincian, TataDetail, type Langkah } from "@/components/ui";
import { TombolCetak } from "@/components/cetak";
import { Logo } from "@/components/merek";

export const metadata = { title: "Surat Jalan" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function DetailSJ({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { u, d } = await muat("sj.lihat", async (k) => ({ sj: (await detailSJ(k, id)) as R | null, peta: await petaGudangSite(k.db) }));
  const sj = d.sj;
  if (!sj) notFound();
  const diGudang = bolehDiGudang(u, "sj.buat", { gudangId: sj.gudang_asal_id, siteId: sj.site_asal_id });
  const diSite = bolehDiSite(u, "sj.terima", sj.site_tujuan_id, d.peta);
  const pelaku = [sj.dibuat_oleh, sj.dikirim_oleh];
  const selisih = (sj.baris as R[]).some((b) => b.qty_terima !== null && Number(b.qty_terima) !== Number(b.qty_kirim));
  const riwayat: Langkah[] = [
    { label: "Draf dibuat", oleh: sj.pembuat, waktu: sj.dibuat_pada },
    ...(sj.status === "DIBATALKAN" ? [{ label: "Dibatalkan", catatan: sj.alasan_batal, nada: "netral" as const }] : []),
    ...(sj.status === "DRAF" ? [{ label: "Menunggu dikirim", nada: "tunggu" as const }] : []),
    ...(sj.dikirim_pada ? [{ label: "Dikirim · stok gudang asal berkurang", oleh: sj.pengirim, waktu: sj.dikirim_pada, nada: "baik" as const }] : []),
    ...(sj.status === "DIKIRIM" ? [{ label: "Dalam perjalanan, menunggu konfirmasi site", nada: "tunggu" as const }] : []),
    ...(sj.diterima_pada ? [{ label: selisih ? "Diterima dengan selisih" : "Diterima lengkap", oleh: sj.penerima_akun, waktu: sj.diterima_pada, catatan: sj.catatan_terima, nada: selisih ? "bahaya" as const : "baik" as const }] : []),
  ];
  return (
    <>
      <div className="mb-6 hidden items-center justify-between print:flex"><Logo lebar={110} /><div className="text-right"><p className="text-lg font-bold">SURAT JALAN</p><p>{sj.nomor}</p></div></div>
      <JudulHalaman judul={sj.nomor} sub={`${sj.gudang_asal} → ${sj.site_tujuan}`} kembali={{ href: "/surat-jalan", label: "Surat Jalan" }}
        status={<Lencana status={sj.status} />} aksi={<TombolCetak />} />
      <TataDetail utama={<>
        <Kartu className="kartu-cetak"><Rincian data={[
          ["Tanggal", tanggal(sj.tanggal)], ["Dari", sj.gudang_asal], ["Ke", `${sj.site_tujuan}${sj.tujuan_keterangan ? ` — ${sj.tujuan_keterangan}` : ""}`],
          ["Penerima", sj.penerima_nama], ["Kendaraan", sj.kendaraan], ["Driver", sj.driver_nama],
          ...(sj.catatan ? [["Catatan", sj.catatan] as [string, string]] : []), ...(sj.catatan_terima ? [["Catatan penerimaan", sj.catatan_terima] as [string, string]] : []),
          ...(sj.alasan_batal ? [["Alasan batal", sj.alasan_batal] as [string, string]] : []),
        ]} /></Kartu>
        <Kartu judul="Barang" className="kartu-cetak">
          <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs uppercase text-gray-500"><th className="py-2">Barang</th><th className="text-right">Dikirim</th><th className="text-right">Diterima</th></tr></thead>
            <tbody className="divide-y divide-gray-100">{(sj.baris as R[]).map((b) => (
              <tr key={b.id}><td className="py-2.5">{b.nama}<span className="block text-xs text-gray-500">{b.kode}{b.keterangan ? ` · ${b.keterangan}` : ""}</span></td>
                <td className="angka text-right">{angka(b.qty_kirim)} {b.satuan}</td>
                <td className={`angka text-right ${b.qty_terima !== null && Number(b.qty_terima) !== Number(b.qty_kirim) ? "font-semibold text-ktu-red" : ""}`}>{b.qty_terima === null ? "—" : `${angka(b.qty_terima)} ${b.satuan}`}</td></tr>
            ))}</tbody></table>
          <div className="mt-10 hidden grid-cols-3 gap-6 text-center text-sm print:grid">{["Dibuat", "Driver", "Penerima"].map((x) => <div key={x}><p>{x}</p><div className="mt-16 border-t border-black pt-1">(.................)</div></div>)}</div>
        </Kartu>
      </>} samping={<>
        {sj.status === "DRAF" && diGudang && (
          <Kartu judul="Kirim" className="tanpa-cetak">
            <FormAksi aksi={aksiKirimSJ} konfirmasi="Kirim sekarang? Stok gudang asal akan dikurangi.">
              <input type="hidden" name="id" value={sj.id} />
              <p className="text-sm text-gray-600">Pastikan barang sudah dimuat. Setelah dikirim, stok gudang asal berkurang dan surat jalan tidak bisa diubah.</p>
              <TombolKirim gaya="utama" besar><i className="ri-truck-line" aria-hidden /> Kirim sekarang</TombolKirim>
            </FormAksi>
          </Kartu>
        )}
        {sj.status === "DIKIRIM" && diSite && (
          <Kartu judul="Konfirmasi barang tiba" className="tanpa-cetak">
            {pelaku.includes(u.id) ? <Info>Anda pembuat atau pengirim surat jalan ini, jadi konfirmasi penerimaan harus dilakukan orang lain di site tujuan.</Info> : (
              <FormAksi aksi={aksiTerimaSJ} konfirmasi="Konfirmasi penerimaan? Tindakan ini permanen.">
                <input type="hidden" name="id" value={sj.id} />
                <p className="text-sm text-gray-600">Hitung barang yang tiba. Bila jumlahnya berbeda, wajib isi catatan.</p>
                <ul className="space-y-2">{(sj.baris as R[]).map((b) => (
                  <li key={b.id} className="grid grid-cols-[1fr_8rem] items-center gap-3"><span className="text-sm">{b.nama}<span className="block text-xs text-gray-500">dikirim {angka(b.qty_kirim)} {b.satuan}</span></span>
                    <input name={`terima.${b.id}`} type="number" step="any" min="0" defaultValue={Number(b.qty_kirim)} inputMode="decimal" aria-label={`Diterima: ${b.nama}`} className={`${kelasIsian} angka`} required /></li>
                ))}</ul>
                <AreaTeks label="Catatan" name="catatan" rows={2} />
                <TombolKirim gaya="utama" besar><i className="ri-check-double-line" aria-hidden /> Konfirmasi diterima</TombolKirim>
              </FormAksi>
            )}
          </Kartu>
        )}
        {sj.status === "DRAF" && diGudang && (
          <details className="tanpa-cetak rounded-2xl bg-white p-5 shadow-md sm:p-6"><summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-ktu-red">Batalkan draf</summary>
            <FormAksi aksi={aksiBatalSJ} className="mt-3"><input type="hidden" name="id" value={sj.id} /><AreaTeks label="Alasan" name="alasan" wajib rows={2} /><TombolKirim gaya="bahaya">Batalkan surat jalan</TombolKirim></FormAksi>
          </details>
        )}
        <Kartu judul="Riwayat" className="tanpa-cetak"><Linimasa format={waktu} langkah={riwayat} /></Kartu>
      </>} />
    </>
  );
}
