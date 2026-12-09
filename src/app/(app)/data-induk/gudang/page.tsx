import { muat } from "@/lib/halaman";
import { daftarGudang, pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Gudang" };
type SP = { cari?: string; site?: string; status?: string; hal?: string };
export default async function Gudang({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", async (k) => ({ h: await daftarGudang(k, { cari: sp.cari, siteId: sp.site, status: sp.status, hal: Number(sp.hal) }), p: await pilihan(k) }));
  return (
    <>
      <JudulHalaman judul="Gudang" sub="Tempat stok disimpan. Setiap gudang berada di satu site."
        aksi={punya(u, "master.kelola") && <TombolLink href="/data-induk/gudang/baru" ikon="ri-add-line">Tambah gudang</TombolLink>} />
      <Saring aksi="/data-induk/gudang">
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nama atau kode" />
        <SaringPilih name="site" label="Site" nilai={sp.site} opsi={d.p.site.map((s) => ({ nilai: s.id, label: s.nama }))} />
        <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
      </Saring>
      <Daftar<Record<string, string>> baris={d.h.baris} kunci={(r) => r.id} href={(r) => `/data-induk/gudang/${r.id}`}
        kolom={[
          { judul: "Gudang", isi: (r) => <>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.kode}</span></> },
          { judul: "Site", isi: (r) => r.site }, { judul: "Posisi stok bersaldo", isi: (r) => r.posisi_bersaldo, kanan: true },
          { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
        ]} kosong={<Kosong judul="Tidak ada gudang yang cocok" ikon="ri-store-3-line" />} />
      <Paginasi {...d.h} dasar="/data-induk/gudang" sp={sp} />
    </>
  );
}
