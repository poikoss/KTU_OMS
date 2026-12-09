import { muat } from "@/lib/halaman";
import { nomorHal, PER_DAFTAR, totalDari, urlHalPertama } from "@/lib/paginasi";
import { redirect } from "next/navigation";
import { Paginasi } from "@/components/data-induk";
import { daftarSJ, ringkasSJ } from "@/lib/services/distribusi";
import { punya } from "@/lib/izin";
import { angka, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringTeks } from "@/components/saring";
import { TabStatus } from "@/components/ringkasan";

export const metadata = { title: "Surat Jalan" };
const STATUS_SJ: [string, string][] = [["DRAF", "Draf"], ["DIKIRIM", "Dalam perjalanan"], ["DITERIMA", "Diterima"], ["DIBATALKAN", "Dibatalkan"]];

export default async function DaftarSuratJalan({ searchParams }: { searchParams: Promise<{ status?: string; cari?: string; hal?: string }> }) {
  const sp = await searchParams;
  const { u, d: { d, jumlah } } = await muat("sj.lihat", async (k) => ({ d: await daftarSJ(k, { ...sp, halaman: nomorHal(sp.hal) }), jumlah: await ringkasSJ(k) }));
  if (nomorHal(sp.hal) > 1 && !d.length) redirect(urlHalPertama("/surat-jalan", sp));
  return (
    <>
      <JudulHalaman judul="Surat Jalan" sub="Pengiriman barang dari gudang ke site. Stok berkurang saat dikirim; site mengonfirmasi saat barang tiba."
        aksi={punya(u, "sj.buat") && <TombolLink href="/surat-jalan/baru" ikon="ri-add-line">Buat surat jalan</TombolLink>} />
      <TabStatus dasar="/surat-jalan" aktif={sp.status} opsi={STATUS_SJ} jumlah={jumlah} lain={{ cari: sp.cari }} />
      <Saring>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nomor, gudang asal, atau site tujuan" />
      </Saring>
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/surat-jalan/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Dari", isi: (r) => r.gudang_asal },
          { judul: "Ke", isi: (r) => r.site_tujuan },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Barang", kanan: true, sembunyiHp: true, isi: (r) => `${angka(r.jumlah_baris)} jenis` },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]} kosong={<Kosong judul={sp.cari || sp.status ? "Tidak ada surat jalan yang cocok" : "Belum ada surat jalan"} teks={sp.cari || sp.status ? "Ubah kata cari atau pilih status lain." : undefined} ikon="ri-truck-line" />} />
      <Paginasi total={totalDari(d)} hal={nomorHal(sp.hal)} perHalaman={PER_DAFTAR} dasar="/surat-jalan" sp={sp} />
    </>
  );
}
