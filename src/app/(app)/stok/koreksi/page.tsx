import { muat } from "@/lib/halaman";
import { daftarKoreksi } from "@/lib/services/stok";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";

export const metadata = { title: "Koreksi Stok" };
export default async function Koreksi() {
  const { u, d } = await muat("stok.lihat", (k) => daftarKoreksi(k));
  return (
    <>
      <JudulHalaman judul="Koreksi Stok" sub="Penyesuaian hasil hitung fisik dan pembalikan salah catat. Stok baru berubah setelah disetujui orang lain."
        aksi={punya(u, "koreksi.buat") && <TombolLink href="/stok/koreksi/baru" ikon="ri-add-line">Ajukan penyesuaian</TombolLink>} />
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/stok/koreksi/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Jenis", isi: (r) => (r.tipe === "PEMBALIKAN" ? "Pembalikan" : "Penyesuaian") },
          { judul: "Gudang", isi: (r) => r.gudang },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Diajukan oleh", isi: (r) => r.pembuat, sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]}
        kosong={<Kosong judul="Belum ada koreksi stok" ikon="ri-scales-3-line" />} />
    </>
  );
}
