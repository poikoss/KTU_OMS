import { muat } from "@/lib/halaman";
import { daftarSite } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Site" };
type SP = { cari?: string; status?: string; hal?: string };
export default async function Site({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", (k) => daftarSite(k, { cari: sp.cari, status: sp.status, hal: Number(sp.hal) }));
  return (
    <>
      <JudulHalaman judul="Site" sub="Lokasi kerja PT KTU. Gudang, karyawan, dan dokumen terikat ke site."
        aksi={punya(u, "master.kelola") && <TombolLink href="/data-induk/site/baru" ikon="ri-add-line">Tambah site</TombolLink>} />
      <Saring aksi="/data-induk/site">
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nama atau kode" />
        <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
      </Saring>
      <Daftar<Record<string, string>> baris={d.baris} kunci={(r) => r.id} href={(r) => `/data-induk/site/${r.id}`}
        kolom={[
          { judul: "Site", isi: (r) => <>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.kode}</span></> },
          { judul: "Gudang aktif", isi: (r) => r.gudang_aktif, kanan: true }, { judul: "Karyawan aktif", isi: (r) => r.karyawan_aktif, kanan: true },
          { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
        ]} kosong={<Kosong judul="Tidak ada site yang cocok" ikon="ri-map-pin-2-line" />} />
      <Paginasi {...d} dasar="/data-induk/site" sp={sp} />
    </>
  );
}
