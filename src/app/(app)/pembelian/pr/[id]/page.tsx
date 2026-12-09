import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPR } from "@/lib/services/pembelian";
import { bolehMemutus, punya } from "@/lib/izin";
import { angka, tanggal, waktu } from "@/lib/format";
import { Daftar, JudulHalaman, Kartu, Lencana, Rincian, TombolLink } from "@/components/ui";
import { KotakPutusan } from "@/components/putusan";
import { aksiPutusPR } from "@/app/aksi/pembelian";

export const metadata = { title: "Permintaan Barang" };
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { u, d } = await muat("pr.lihat", (k) => detailPR(k, id));
  if (!d) notFound();
  const cek = bolehMemutus(u, "PR", d.site_id, [d.dibuat_oleh]);
  return (
    <>
      <JudulHalaman judul={d.nomor} sub={`Permintaan untuk ${d.site}`} kembali={{ href: "/pembelian/pr", label: "Permintaan Barang" }}
        aksi={<><Lencana status={d.status} />{d.status === "DISETUJUI" && punya(u, "po.buat") && <TombolLink href={`/pembelian/po/baru?pr=${d.id}`} ikon="ri-shopping-bag-3-line">Buat PO</TombolLink>}</>} />
      <div className="space-y-5">
        <Kartu><Rincian data={[
          ["Tanggal", tanggal(d.tanggal)], ["Keperluan", d.keperluan], ["Diajukan oleh", `${d.pembuat} · ${waktu(d.dibuat_pada)}`],
          ...(d.pemutus ? [["Diputus oleh", `${d.pemutus} · ${waktu(d.diputus_pada)}`], ["Catatan", d.catatan_putusan]] as [string, string][] : []),
          ["PO terkait", d.po.length ? d.po.map((p: { id: string; nomor: string }) => <Link key={p.id} href={`/pembelian/po/${p.id}`} className="mr-2 underline">{p.nomor}</Link>) : "—"],
        ]} /></Kartu>
        <Daftar<Record<string, string>> baris={d.baris} kunci={(r) => r.id} kolom={[
          { judul: "Barang", isi: (r) => <>{r.deskripsi}{r.part_number && <span className="block text-xs text-gray-500">{r.part_number}</span>}</> },
          { judul: "Jumlah", kanan: true, isi: (r) => `${angka(r.qty)} ${r.satuan}` },
          { judul: "Keterangan", isi: (r) => r.keterangan ?? "—" },
        ]} />
        {d.status === "DIAJUKAN" && <Kartu judul="Keputusan"><KotakPutusan aksi={aksiPutusPR} id={d.id} boleh={cek.ok} alasan={cek.alasan} /></Kartu>}
      </div>
    </>
  );
}
