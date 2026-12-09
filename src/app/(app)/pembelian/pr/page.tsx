import { muat } from "@/lib/halaman";
import { daftarPR, ringkasPR } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { angka, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringTeks } from "@/components/saring";
import { TabStatus } from "@/components/ringkasan";

const STATUS_PR: [string, string][] = [["DIAJUKAN", "Menunggu persetujuan"], ["DISETUJUI", "Disetujui"], ["DITOLAK", "Ditolak"], ["DIBATALKAN", "Dibatalkan"]];

export const metadata = { title: "Permintaan Barang" };
export default async function DaftarPR({ searchParams }: { searchParams: Promise<{ status?: string; cari?: string }> }) {
  const sp = await searchParams;
  const { u, d: { d, jumlah } } = await muat("pr.lihat", async (k) => ({ d: await daftarPR(k, sp), jumlah: await ringkasPR(k) }));
  return (
    <>
      <JudulHalaman judul="Permintaan Barang (PR)" sub="Permintaan dari site. Setelah disetujui, Purchasing dapat membuat PO."
        aksi={punya(u, "pr.buat") && <TombolLink href="/pembelian/pr/baru" ikon="ri-add-line">Buat permintaan</TombolLink>} />
      <TabStatus dasar="/pembelian/pr" aktif={sp.status} opsi={STATUS_PR} jumlah={jumlah} lain={{ cari: sp.cari }} />
      <Saring>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nomor, keperluan, atau site" />
      </Saring>
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/pembelian/pr/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Site", isi: (r) => r.site },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Barang", kanan: true, isi: (r) => `${angka(r.jumlah_baris)} baris` },
          { judul: "Oleh", isi: (r) => r.pembuat, sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]} kosong={<Kosong judul={sp.cari || sp.status ? "Tidak ada permintaan yang cocok" : "Belum ada permintaan barang"} teks={sp.cari || sp.status ? "Ubah kata cari atau pilih status lain." : undefined} ikon="ri-file-list-3-line" />} />
    </>
  );
}
