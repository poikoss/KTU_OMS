import { notFound } from "next/navigation";
import Link from "next/link";
import { muat } from "@/lib/halaman";
import { detailKategori } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { aksiAktifKategori, aksiSimpanKategori } from "@/app/aksi/master";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { DaftarPemakaian, FormStatusAktif, PesanSimpan } from "@/components/data-induk";
import { JudulHalaman, Kartu, Lencana, Rincian } from "@/components/ui";

export const metadata = { title: "Kategori" };
export default async function DetailKategori({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d: x } = await muat("master.lihat", (k) => detailKategori(k, id));
  if (!x) notFound();
  const kelola = punya(u, "master.kelola");
  return (
    <>
      <JudulHalaman judul={x.nama} kembali={{ href: "/data-induk/kategori", label: "Kategori" }} status={<Lencana status={x.aktif ? "AKTIF" : "NONAKTIF"} />} />
      <PesanSimpan pesan={sp.pesan} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Kartu judul="Data kategori">
            {kelola ? (
              <FormAksi aksi={aksiSimpanKategori}>
                <input type="hidden" name="id" value={id} />
                <Isian label="Nama" name="nama" wajib maxLength={80} defaultValue={x.nama} />
                <TombolKirim>Simpan perubahan</TombolKirim>
              </FormAksi>
            ) : <Rincian data={[["Nama", x.nama]]} />}
            <p className="mt-4 text-xs text-gray-500">Dibuat {tanggal(x.dibuat_pada)}</p>
          </Kartu>
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Dipakai oleh barang" aksi={<Link href={`/data-induk/barang?kategori=${id}&status=`} className="text-sm font-medium text-gray-500 hover:text-primary">Lihat →</Link>}>
            <DaftarPemakaian data={[["Barang aktif", Number(x.barang_aktif)], ["Semua barang", Number(x.jumlah_barang)]]} />
          </Kartu>
          {kelola && <Kartu judul={x.aktif ? "Nonaktifkan kategori" : "Aktifkan kategori"}><FormStatusAktif id={id} aktif={x.aktif} aksi={aksiAktifKategori} label="kategori"
            catatan={x.aktif ? <p className="text-xs text-gray-500">Barang yang sudah memakai kategori ini tetap memegangnya.</p> : undefined} /></Kartu>}
        </div>
      </div>
    </>
  );
}
