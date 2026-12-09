import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailVendor } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { aksiAktifVendor } from "@/app/aksi/master";
import { DaftarPemakaian, FormStatusAktif, PesanSimpan } from "@/components/data-induk";
import { JudulHalaman, Kartu, Lencana, Rincian, cx, kelasTombol } from "@/components/ui";
import { FormVendor } from "../form-vendor";

export const metadata = { title: "Vendor" };
export default async function DetailVendor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ubah?: string; pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d: v } = await muat("vendor.lihat", (k) => detailVendor(k, id));
  if (!v) notFound();
  const kelola = punya(u, "po.buat") || punya(u, "master.kelola");
  return (
    <>
      <JudulHalaman judul={v.nama} sub={v.kode} kembali={{ href: "/pembelian/vendor", label: "Vendor" }} status={<Lencana status={v.aktif ? "AKTIF" : "NONAKTIF"} />} />
      <PesanSimpan pesan={sp.pesan} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Kartu judul="Data vendor">
            {sp.ubah === "1" && kelola ? <FormVendor v={v} /> : (
              <>
                <Rincian data={[["Kode", v.kode], ["Kontak", v.kontak], ["Telepon", v.telepon], ["Email", v.email], ["Alamat", v.alamat], ["Catatan", v.catatan], ["Terdaftar", tanggal(v.dibuat_pada)]]} />
                {kelola && <Link href={`/pembelian/vendor/${id}?ubah=1`} className={cx(kelasTombol("garis"), "mt-5")}><i className="ri-edit-line" aria-hidden />Ubah data</Link>}
              </>
            )}
          </Kartu>
          {v.po && (
            <Kartu judul="PO terbaru" aksi={<Link href={`/pembelian/po?cari=${encodeURIComponent(v.nama)}`} className="text-sm font-medium text-gray-500 hover:text-primary">Semua →</Link>}>
              {v.po.length ? (
                <ul className="-my-2 divide-y divide-gray-100">
                  {v.po.map((p: Record<string, string>) => (
                    <li key={p.id}><Link href={`/pembelian/po/${p.id}`} className="flex items-center justify-between gap-3 py-3 transition-colors hover:text-ktu-red">
                      <span className="min-w-0"><span className="block font-medium">{p.nomor}</span><span className="text-xs text-gray-500">{p.site} · {tanggal(p.tanggal)}</span></span>
                      <Lencana status={p.status} /></Link></li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">Belum ada PO untuk vendor ini.</p>}
            </Kartu>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Dipakai di">
            <DaftarPemakaian data={[["PO terbuka", v.poTerbuka], ["Semua PO", v.jumlahPo], ["Penawaran", v.jumlahPenawaran]]} />
          </Kartu>
          {kelola && <Kartu judul={v.aktif ? "Nonaktifkan vendor" : "Aktifkan vendor"}><FormStatusAktif id={id} aktif={v.aktif} aksi={aksiAktifVendor} label="vendor" /></Kartu>}
        </div>
      </div>
    </>
  );
}
