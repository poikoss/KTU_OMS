import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailSite } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { aksiAktifSite } from "@/app/aksi/master";
import { DaftarPemakaian, FormStatusAktif, PesanSimpan } from "@/components/data-induk";
import { JudulHalaman, Kartu, Lencana, Rincian, TombolLink, cx, kelasTombol } from "@/components/ui";
import { FormSite } from "../form-site";

export const metadata = { title: "Site" };
export default async function DetailSite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ubah?: string; pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d: s } = await muat("master.lihat", (k) => detailSite(k, id));
  if (!s) notFound();
  const kelola = punya(u, "master.kelola");
  const p = s.pemakaian;
  return (
    <>
      <JudulHalaman judul={s.nama} sub={s.kode} kembali={{ href: "/data-induk/site", label: "Site" }} status={<Lencana status={s.aktif ? "AKTIF" : "NONAKTIF"} />} />
      <PesanSimpan pesan={sp.pesan} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Kartu judul="Data site">
            {sp.ubah === "1" && kelola ? <FormSite s={s} /> : (
              <>
                <Rincian data={[["Kode", s.kode], ["Nama", s.nama], ["Dibuat", tanggal(s.dibuat_pada)]]} />
                {kelola && <Link href={`/data-induk/site/${id}?ubah=1`} className={cx(kelasTombol("garis"), "mt-5")}><i className="ri-edit-line" aria-hidden />Ubah nama</Link>}
              </>
            )}
          </Kartu>
          <Kartu judul="Gudang di site ini" aksi={kelola && s.aktif && <TombolLink href={`/data-induk/gudang/baru?site=${id}`} gaya="garis" ikon="ri-add-line">Tambah gudang</TombolLink>}>
            {s.gudang.length ? (
              <ul className="-my-2 divide-y divide-gray-100">
                {s.gudang.map((g: Record<string, string>) => (
                  <li key={g.id}><Link href={`/data-induk/gudang/${g.id}`} className="flex items-center justify-between gap-3 py-3 transition-colors hover:text-ktu-red">
                    <span className="min-w-0"><span className="block font-medium">{g.nama}</span><span className="text-xs text-gray-500">{g.kode}</span></span>
                    <Lencana status={g.aktif ? "AKTIF" : "NONAKTIF"} /></Link></li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">Belum ada gudang.</p>}
          </Kartu>
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Terkait dengan site ini">
            <DaftarPemakaian data={[["Gudang aktif", p.gudang_aktif], ["Karyawan aktif", p.karyawan_aktif], ["Permintaan menunggu", p.pr_terbuka], ["PO terbuka", p.po_terbuka], ["Surat jalan belum selesai", p.sj_terbuka], ["Semua dokumen (PR, PO, SJ)", p.dokumen]]} />
          </Kartu>
          {kelola && <Kartu judul={s.aktif ? "Nonaktifkan site" : "Aktifkan site"}><FormStatusAktif id={id} aktif={s.aktif} aksi={aksiAktifSite} label="site" /></Kartu>}
        </div>
      </div>
    </>
  );
}
