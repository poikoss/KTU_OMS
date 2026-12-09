import { muat } from "@/lib/halaman";
import { nomorHal, PER_DAFTAR, totalDari, urlHalPertama } from "@/lib/paginasi";
import { redirect } from "next/navigation";
import { Paginasi } from "@/components/data-induk";
import { daftarPO, ringkasPO } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { angka, rupiah, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringTeks } from "@/components/saring";
import { TabStatus } from "@/components/ringkasan";

const STATUS_PO: [string, string][] = [["DIAJUKAN", "Menunggu persetujuan"], ["TERBIT", "Terbit"], ["DITUTUP", "Ditutup"], ["DITOLAK", "Ditolak"], ["DIBATALKAN", "Dibatalkan"]];

export const metadata = { title: "Purchase Order" };
export default async function DaftarPO({ searchParams }: { searchParams: Promise<{ status?: string; cari?: string; hal?: string }> }) {
  const sp = await searchParams;
  const { u, d: { d, jumlah } } = await muat("po.lihat", async (k) => ({ d: await daftarPO(k, { ...sp, halaman: nomorHal(sp.hal) }), jumlah: await ringkasPO(k) }));
  if (nomorHal(sp.hal) > 1 && !d.length) redirect(urlHalPertama("/pembelian/po", sp));
  const harga = punya(u, "harga.lihat");
  return (
    <>
      <JudulHalaman judul="Purchase Order" sub="Harga di PO adalah harga pesanan, bukan harga beli akhir. Harga akhir mengikuti faktur dan nota."
        aksi={punya(u, "po.buat") && <TombolLink href="/pembelian/po/baru" ikon="ri-add-line">Buat PO</TombolLink>} />
      <TabStatus dasar="/pembelian/po" aktif={sp.status} opsi={STATUS_PO} jumlah={jumlah} lain={{ cari: sp.cari }} />
      <Saring>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder={harga ? "Nomor PO atau vendor" : "Nomor PO"} />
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
        ]} kosong={<Kosong judul={sp.cari || sp.status ? "Tidak ada PO yang cocok" : "Belum ada PO"} teks={sp.cari || sp.status ? "Ubah kata cari atau pilih status lain." : undefined} ikon="ri-shopping-bag-3-line" />} />
      <Paginasi total={totalDari(d)} hal={nomorHal(sp.hal)} perHalaman={PER_DAFTAR} dasar="/pembelian/po" sp={sp} />
    </>
  );
}
