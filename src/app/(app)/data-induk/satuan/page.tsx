import { muat } from "@/lib/halaman";
import { daftarSatuan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { aksiSimpanSatuan } from "@/app/aksi/master";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { Daftar, JudulHalaman, Kartu, Kosong, Lencana } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Satuan" };
type SP = { cari?: string; status?: string; hal?: string };
export default async function HalamanSatuan({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", (k) => daftarSatuan(k, { cari: sp.cari, status: sp.status, hal: Number(sp.hal) }));
  const kelola = punya(u, "master.kelola");
  return (
    <>
      <JudulHalaman judul="Satuan" sub="Satuan barang. Kode satuan tampil di semua dokumen dan bersifat permanen." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className={kelola ? "min-w-0 lg:col-span-2" : "min-w-0 lg:col-span-3"}>
          <Saring aksi="/data-induk/satuan">
            <SaringTeks name="cari" label="Cari" nilai={sp.cari} />
            <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
          </Saring>
          <Daftar<Record<string, string>> baris={d.baris} kunci={(r) => r.id} href={(r) => `/data-induk/satuan/${r.id}`}
            kolom={[
              { judul: "Satuan", isi: (r) => <>{r.kode}<span className="block text-xs font-normal text-gray-500">{r.nama}</span></> },
              { judul: "Barang aktif", isi: (r) => r.barang_aktif, kanan: true }, { judul: "Semua barang", isi: (r) => r.jumlah_barang, kanan: true },
              { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
            ]} kosong={<Kosong judul="Tidak ada data yang cocok" ikon="ri-ruler-line" />} />
          <Paginasi {...d} dasar="/data-induk/satuan" sp={sp} />
        </div>
        {kelola && (
          <div className="min-w-0">
            <Kartu judul="Tambah satuan">
              <FormAksi aksi={aksiSimpanSatuan}>
              <Isian label="Kode" name="kode" wajib maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" petunjuk="mis. PCS, LTR. Permanen." />
              <Isian label="Nama" name="nama" wajib maxLength={60} placeholder="mis. Pieces" />
                <TombolKirim>Tambah</TombolKirim>
              </FormAksi>
            </Kartu>
          </div>
        )}
      </div>
    </>
  );
}
