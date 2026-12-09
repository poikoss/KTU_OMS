import { muat } from "@/lib/halaman";
import { daftarKategori } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { aksiSimpanKategori } from "@/app/aksi/master";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { Daftar, JudulHalaman, Kartu, Kosong, Lencana } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Kategori" };
type SP = { cari?: string; status?: string; hal?: string };
export default async function HalamanKategori({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", (k) => daftarKategori(k, { cari: sp.cari, status: sp.status, hal: Number(sp.hal) }));
  const kelola = punya(u, "master.kelola");
  return (
    <>
      <JudulHalaman judul="Kategori" sub="Pengelompokan barang untuk pencarian dan laporan." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className={kelola ? "min-w-0 lg:col-span-2" : "min-w-0 lg:col-span-3"}>
          <Saring aksi="/data-induk/kategori">
            <SaringTeks name="cari" label="Cari" nilai={sp.cari} />
            <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
          </Saring>
          <Daftar<Record<string, string>> baris={d.baris} kunci={(r) => r.id} href={(r) => `/data-induk/kategori/${r.id}`}
            kolom={[
              { judul: "Kategori", isi: (r) => r.nama },
              { judul: "Barang aktif", isi: (r) => r.barang_aktif, kanan: true }, { judul: "Semua barang", isi: (r) => r.jumlah_barang, kanan: true },
              { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
            ]} kosong={<Kosong judul="Tidak ada data yang cocok" ikon="ri-price-tag-line" />} />
          <Paginasi {...d} dasar="/data-induk/kategori" sp={sp} />
        </div>
        {kelola && (
          <div className="min-w-0">
            <Kartu judul="Tambah kategori">
              <FormAksi aksi={aksiSimpanKategori}>
              <Isian label="Nama kategori" name="nama" wajib maxLength={80} />
                <TombolKirim>Tambah</TombolKirim>
              </FormAksi>
            </Kartu>
          </div>
        )}
      </div>
    </>
  );
}
