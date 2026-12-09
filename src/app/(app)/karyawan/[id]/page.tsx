import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { dataPribadi, detailKaryawan } from "@/lib/services/karyawan";
import { pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { tanggal, waktu } from "@/lib/format";
import { aksiSimpanPribadi } from "@/app/aksi/lain";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { Info, JudulHalaman, Kartu, Lencana, Rincian, kelasTombol } from "@/components/ui";
import { FormKaryawan } from "../form-karyawan";

export const metadata = { title: "Karyawan" };
export default async function DetailKaryawan({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ buka?: string; ubah?: string; pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const buka = sp.buka === "1" || sp.ubah === "pribadi";
  const { u, d } = await muat("karyawan.lihat", async (k) => ({
    kr: await detailKaryawan(k, id), p: await pilihan(k),
    pribadi: punya(k.u, "karyawan.pribadi.lihat") ? await dataPribadi(k, id, buka) : undefined,
  }));
  if (!d.kr) notFound();
  const kr = d.kr;
  const pr = d.pribadi;
  return (
    <>
      <JudulHalaman judul={kr.nama} sub={[kr.nomor_karyawan, kr.jabatan, kr.site].filter(Boolean).join(" · ")} kembali={{ href: "/karyawan", label: "Karyawan" }} status={<Lencana status={kr.status_aktif} />} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Kartu judul="Data dasar">
          {sp.ubah === "dasar" && punya(u, "karyawan.kelola") ? <FormKaryawan k={kr} site={d.p.site} /> : (
            <>
              <Rincian data={[["Nomor", kr.nomor_karyawan], ["Jabatan", kr.jabatan], ["Site", kr.site], ["Status kepegawaian", kr.status_kepegawaian], ["Tanggal masuk", tanggal(kr.tanggal_masuk)], ["Akun aplikasi", kr.login_id ?? "Belum punya"]]} />
              {punya(u, "karyawan.kelola") && <Link href={`/karyawan/${id}?ubah=dasar`} className={`${kelasTombol("garis")} mt-4`}>Ubah data dasar</Link>}
            </>
          )}
        </Kartu>
        {pr !== undefined && (
          <Kartu judul={<span className="flex items-center gap-2"><i className="ri-lock-2-line text-ktu-red" aria-hidden />Data pribadi (rahasia)</span>}>
            {sp.pesan === "pribadi" && <div className="mb-3"><Info nada="baik">Data pribadi disimpan.</Info></div>}
            {sp.ubah === "pribadi" && punya(u, "karyawan.pribadi.kelola") ? (
              <FormAksi aksi={aksiSimpanPribadi}>
                <input type="hidden" name="id" value={id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Isian label="NIK" name="nik" inputMode="numeric" maxLength={16} defaultValue={pr?.nik ?? ""} autoComplete="off" />
                  <Isian label="Tempat lahir" name="tempat_lahir" defaultValue={pr?.tempat_lahir ?? ""} autoComplete="off" />
                  <Isian label="Tanggal lahir" name="tanggal_lahir" type="date" defaultValue={pr?.tanggal_lahir ?? ""} />
                  <Isian label="Alamat" name="alamat" defaultValue={pr?.alamat ?? ""} autoComplete="off" />
                  <Isian label="Bank" name="bank" defaultValue={pr?.bank ?? ""} />
                  <Isian label="No. rekening" name="no_rekening" defaultValue={pr?.no_rekening ?? ""} autoComplete="off" />
                  <Isian label="No. BPJS Ketenagakerjaan" name="no_bpjs_tk" defaultValue={pr?.no_bpjs_tk ?? ""} autoComplete="off" />
                  <Isian label="No. BPJS Kesehatan" name="no_bpjs_kes" defaultValue={pr?.no_bpjs_kes ?? ""} autoComplete="off" />
                </div>
                <TombolKirim>Simpan data pribadi</TombolKirim>
              </FormAksi>
            ) : !pr ? <p className="text-sm text-gray-500">Belum ada data pribadi.</p> : (
              <>
                <Rincian data={[["NIK", pr.nik], ["Tempat lahir", pr.tempat_lahir], ["Tanggal lahir", pr.termasking ? pr.tanggal_lahir : tanggal(pr.tanggal_lahir)], ["Alamat", pr.alamat], ["Bank", pr.bank], ["No. rekening", pr.no_rekening], ["BPJS TK", pr.no_bpjs_tk], ["BPJS Kesehatan", pr.no_bpjs_kes]]} />
                <p className="mt-3 text-xs text-gray-500">Terakhir diubah {waktu(pr.diubah_pada)}</p>
              </>
            )}
            {sp.ubah !== "pribadi" && (
              <div className="mt-4 flex flex-wrap gap-2">
                {pr?.termasking && <Link prefetch={false} href={`/karyawan/${id}?buka=1`} className={kelasTombol("garis")}><i className="ri-eye-line" aria-hidden /> Tampilkan lengkap</Link>}
                {pr && !pr.termasking && <Link href={`/karyawan/${id}`} className={kelasTombol("garis")}><i className="ri-eye-off-line" aria-hidden /> Sembunyikan</Link>}
                {punya(u, "karyawan.pribadi.kelola") && <Link prefetch={false} href={`/karyawan/${id}?ubah=pribadi`} className={kelasTombol("halus")}>Ubah data pribadi</Link>}
              </div>
            )}
            <p className="mt-3 text-xs text-gray-500">Setiap kali data lengkap ditampilkan, tercatat di jejak audit atas nama Anda.</p>
          </Kartu>
        )}
      </div>
    </>
  );
}
