import { muat } from "@/lib/halaman";
import { daftarBarang, pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Barang" };
type SP = { cari?: string; kategori?: string; satuan?: string; status?: string; hal?: string };

export default async function Barang({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", async (k) => ({
    h: await daftarBarang(k, { cari: sp.cari, kategoriId: sp.kategori, satuanId: sp.satuan, status: sp.status ?? "AKTIF", hal: Number(sp.hal) }),
    p: await pilihan(k),
  }));
  return (
    <>
      <JudulHalaman judul="Barang" sub="Katalog barang dengan kode permanen. Kode lama dari workbook bisa dicari di sini."
        aksi={punya(u, "master.kelola") && <TombolLink href="/data-induk/barang/baru" ikon="ri-add-line">Tambah barang</TombolLink>} />
      <Saring aksi="/data-induk/barang">
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nama, kode, part number, merk, kode lama" />
        <SaringPilih name="kategori" label="Kategori" nilai={sp.kategori} opsi={d.p.kategori.map((o) => ({ nilai: o.id, label: o.nama }))} />
        <SaringPilih name="satuan" label="Satuan" nilai={sp.satuan} opsi={d.p.satuan.map((o) => ({ nilai: o.id, label: o.kode }))} />
        <SaringPilih name="status" label="Status" nilai={sp.status ?? "AKTIF"} semua="Semua status" opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
      </Saring>
      <Daftar<Record<string, string>> baris={d.h.baris} kunci={(r) => r.id} href={(r) => `/data-induk/barang/${r.id}`}
        kolom={[
          { judul: "Barang", isi: (r) => <>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.kode}{r.kode_lama ? ` · lama: ${r.kode_lama}` : ""}</span></> },
          { judul: "Part number", isi: (r) => r.part_number ?? "—" }, { judul: "Merk", isi: (r) => r.merk ?? "—", sembunyiHp: true },
          { judul: "Kategori", isi: (r) => r.kategori ?? "—", sembunyiHp: true }, { judul: "Satuan", isi: (r) => r.satuan },
          { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
        ]} kosong={<Kosong judul="Tidak ada barang yang cocok" teks="Ubah kata kunci atau saringan." ikon="ri-barcode-box-line" />} />
      <Paginasi {...d.h} dasar="/data-induk/barang" sp={sp} />
    </>
  );
}
