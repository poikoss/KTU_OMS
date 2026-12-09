import { muat } from "@/lib/halaman";
import { daftarPO } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { angka, rupiah, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";

export const metadata = { title: "Purchase Order" };
export default async function DaftarPO({ searchParams }: { searchParams: Promise<{ status?: string; cari?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("po.lihat", (k) => daftarPO(k, sp));
  const harga = punya(u, "harga.lihat");
  return (
    <>
      <JudulHalaman judul="Purchase Order" sub="Harga di PO adalah harga pesanan, bukan harga beli akhir. Harga akhir mengikuti faktur dan nota."
        aksi={punya(u, "po.buat") && <TombolLink href="/pembelian/po/baru" ikon="ri-add-line">Buat PO</TombolLink>} />
      <Saring>
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder={harga ? "Nomor PO atau vendor" : "Nomor PO"} />
        <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[["DIAJUKAN", "Menunggu persetujuan"], ["TERBIT", "Terbit"], ["DITUTUP", "Ditutup"], ["DITOLAK", "Ditolak"], ["DIBATALKAN", "Dibatalkan"]].map(([nilai, label]) => ({ nilai, label }))} />
      </Saring>
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/pembelian/po/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => <>{r.nomor}{Number(r.revisi_berlaku) > 0 && <span className="ml-1 text-xs text-gray-500">rev {r.revisi_berlaku}</span>}</> },
          ...(harga ? [{ judul: "Vendor", isi: (r: Record<string, string>) => r.vendor }] : []),
          { judul: "Tujuan", isi: (r) => r.site },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          ...(harga ? [{ judul: "Total PO", kanan: true, isi: (r: Record<string, string>) => rupiah(r.total_hitung) }] : []),
          { judul: "Penerimaan", kanan: true, sembunyiHp: true, isi: (r) => angka(r.jumlah_penerimaan) },
          { judul: "Status", isi: (r) => <span className="inline-flex flex-wrap gap-1"><Lencana status={r.status} />{r.ada_ajuan && r.status === "TERBIT" && <Lencana status="DIAJUKAN" label="Revisi diajukan" />}</span> },
        ]} kosong={<Kosong judul="Belum ada PO" ikon="ri-shopping-bag-3-line" />} />
    </>
  );
}
