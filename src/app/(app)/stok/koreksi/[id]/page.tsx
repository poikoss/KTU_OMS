import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailKoreksi } from "@/lib/services/stok";
import { bolehMemutus } from "@/lib/izin";
import { angka, tanggal, waktu } from "@/lib/format";
import { Daftar, JudulHalaman, Kartu, Lencana, Linimasa, Rincian, TataDetail } from "@/components/ui";
import { langkahPutusan } from "@/lib/linimasa";
import { KotakPutusan } from "@/components/putusan";
import { aksiPutusKoreksi } from "@/app/aksi/stok";

export const metadata = { title: "Koreksi Stok" };
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { u, d } = await muat("stok.lihat", (k) => detailKoreksi(k, id));
  if (!d) notFound();
  const cek = bolehMemutus(u, "KOREKSI_STOK", d.site_id, [d.dibuat_oleh]);
  return (
    <>
      <JudulHalaman judul={d.nomor} sub={d.tipe === "PEMBALIKAN" ? "Pembalikan salah catat" : "Penyesuaian stok"} kembali={{ href: "/stok/koreksi", label: "Koreksi Stok" }} status={<Lencana status={d.status} />} />
      <TataDetail
        utama={<>
          <Kartu judul="Rincian koreksi"><Rincian data={[
            ["Gudang", d.gudang], ["Tanggal", tanggal(d.tanggal)], ["Jenis", d.tipe === "PEMBALIKAN" ? "Pembalikan" : "Penyesuaian"], ["Alasan", d.alasan],
            ...(d.mutasi_asal_nomor ? [["Membalik catatan", d.mutasi_asal_nomor] as [string, string]] : []),
          ]} /></Kartu>
          <Daftar<Record<string, string>> judul={`Barang & selisih (${d.baris.length})`} baris={d.baris} kunci={(r) => r.id} kolom={[
            { judul: "Barang", isi: (r) => <>{r.nama}<span className="block text-xs text-gray-500">{r.kode}</span></> },
            { judul: "Selisih", kanan: true, isi: (r) => <span className={Number(r.qty) > 0 ? "text-emerald-700" : "text-orange-700"}>{Number(r.qty) > 0 ? "+" : ""}{angka(r.qty)} {r.satuan}</span> },
            { judul: "Keterangan", isi: (r) => r.keterangan ?? "—" },
          ]} />
        </>}
        samping={<>
          {d.status === "DIAJUKAN" && <Kartu judul="Keputusan"><KotakPutusan aksi={aksiPutusKoreksi} id={d.id} boleh={cek.ok} alasan={cek.alasan} catatanSetuju="Bila disetujui, stok langsung diperbarui sesuai selisih di samping." /></Kartu>}
          <Kartu judul="Riwayat"><Linimasa format={waktu} langkah={langkahPutusan(d)} /></Kartu>
        </>} />
    </>
  );
}
