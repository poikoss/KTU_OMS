import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailGudang, pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { aksiAktifGudang } from "@/app/aksi/master";
import { DaftarPemakaian, FormStatusAktif, PesanSimpan } from "@/components/data-induk";
import { JudulHalaman, Kartu, Lencana, Rincian, cx, kelasTombol } from "@/components/ui";
import { FormGudang } from "../form-gudang";

export const metadata = { title: "Gudang" };
export default async function DetailGudang({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ubah?: string; pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", async (k) => ({ g: await detailGudang(k, id), p: await pilihan(k) }));
  if (!d.g) notFound();
  const g = d.g;
  const kelola = punya(u, "master.kelola");
  const p = g.pemakaian;
  const site = d.p.site.some((s) => s.id === g.site_id) ? d.p.site : [...d.p.site, { id: g.site_id, nama: `${g.site} (nonaktif)` }];
  return (
    <>
      <JudulHalaman judul={g.nama} sub={`${g.kode} · ${g.site}`} kembali={{ href: "/data-induk/gudang", label: "Gudang" }} status={<Lencana status={g.aktif ? "AKTIF" : "NONAKTIF"} />} />
      <PesanSimpan pesan={sp.pesan} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Kartu judul="Data gudang">
            {sp.ubah === "1" && kelola ? <FormGudang g={g} site={site} siteTerkunci={!!(p.mutasi || p.penerimaan || p.peran)} /> : (
              <>
                <Rincian data={[["Kode", g.kode], ["Nama", g.nama], ["Site", <Link key="s" href={`/data-induk/site/${g.site_id}`} className="underline-offset-2 hover:underline">{g.site}</Link>], ["Dibuat", tanggal(g.dibuat_pada)]]} />
                {kelola && <Link href={`/data-induk/gudang/${id}?ubah=1`} className={cx(kelasTombol("garis"), "mt-5")}><i className="ri-edit-line" aria-hidden />Ubah data</Link>}
              </>
            )}
          </Kartu>
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Dipakai di">
            <DaftarPemakaian data={[["Barang dengan sisa stok", p.posisi_bersaldo], ["Catatan stok (ledger)", p.mutasi], ["Penerimaan barang", p.penerimaan], ["Surat jalan belum selesai", p.sj_terbuka], ["Koreksi stok menunggu", p.koreksi_menunggu], ["PO terbuka", p.po_terbuka], ["Penugasan peran", p.peran]]} />
          </Kartu>
          {kelola && <Kartu judul={g.aktif ? "Nonaktifkan gudang" : "Aktifkan gudang"}><FormStatusAktif id={id} aktif={g.aktif} aksi={aksiAktifGudang} label="gudang" /></Kartu>}
        </div>
      </div>
    </>
  );
}
