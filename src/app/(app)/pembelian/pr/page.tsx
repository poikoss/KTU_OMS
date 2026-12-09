import { muat } from "@/lib/halaman";
import { daftarPR } from "@/lib/services/pembelian";
import { punya } from "@/lib/izin";
import { angka, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";

export const metadata = { title: "Permintaan Barang" };
export default async function DaftarPR() {
  const { u, d } = await muat("pr.lihat", (k) => daftarPR(k));
  return (
    <>
      <JudulHalaman judul="Permintaan Barang (PR)" sub="Permintaan dari site. Setelah disetujui, Purchasing dapat membuat PO."
        aksi={punya(u, "pr.buat") && <TombolLink href="/pembelian/pr/baru" ikon="ri-add-line">Buat permintaan</TombolLink>} />
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/pembelian/pr/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Site", isi: (r) => r.site },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Barang", kanan: true, isi: (r) => `${angka(r.jumlah_baris)} baris` },
          { judul: "Oleh", isi: (r) => r.pembuat, sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]} kosong={<Kosong judul="Belum ada permintaan barang" ikon="ri-file-list-3-line" />} />
    </>
  );
}
