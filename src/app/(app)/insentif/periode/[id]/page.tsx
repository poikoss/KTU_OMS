import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { angka, tanggal, waktu } from "@/lib/format";
import { detailPeriode } from "@/lib/services/insentif";
import { aksiAjukanTutupPeriode, aksiPutusTutupPeriode } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { KotakPutusan } from "@/components/putusan";
import { Info, JudulHalaman, Kartu, Lencana, Rincian, Tertunda } from "@/components/ui";

export const metadata = { title: "Periode insentif" };

export default async function DetailPeriode({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { d: p } = await muat("insentif.lihat", (k) => detailPeriode(k, id));
  if (!p) notFound();
  const terkunci = p.kaitan.mode === "KUNCI";

  return (
    <>
      <JudulHalaman judul={`Periode ${p.kode}`} sub={`${tanggal(p.mulai)} – ${tanggal(p.selesai)}`} kembali={{ href: "/insentif#periode", label: "Insentif Driver" }} />
      <div className="mb-6 space-y-3">
        {sp.pesan === "diajukan" && <Info nada="baik">Penutupan periode diajukan dan menunggu persetujuan orang lain.</Info>}
        {sp.pesan === "diputus" && <Info nada="baik">Keputusan penutupan periode tersimpan.</Info>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Kartu judul="Ringkasan periode" aksi={<Lencana status={p.status} />}>
            <Rincian data={[
              ["Rentang", `${tanggal(p.mulai)} – ${tanggal(p.selesai)}`],
              ["Ritase berlaku", `${angka(p.ritaseBerlaku)} catatan · ${angka(p.totalRit)} rit`],
              ["Koreksi menunggu", p.koreksiMenunggu ? <span className="font-semibold text-amber-800">{angka(p.koreksiMenunggu)} pengajuan</span> : "Tidak ada"],
              ["Dibuat oleh", p.pembuat ?? "—"],
              ...(p.status === "DITUTUP" ? [["Ditutup", <>{p.penutup ?? "—"}<span className="block text-xs text-gray-500">{p.ditutup_pada ? waktu(p.ditutup_pada) : ""}</span></>] as [string, React.ReactNode]] : []),
            ]} />
            <p className="mt-4 text-xs text-gray-500">Ritase dan rit dihitung sesuai cakupan site Anda; ritase yang dibatalkan atau diganti tidak dihitung. Nilai insentif belum dihitung (Q-INC).</p>
          </Kartu>

          <Kartu judul="Koreksi ritase yang menunggu" id="koreksi">
            {p.koreksiTerlihat.length ? (
              <ul className="divide-y divide-gray-100">
                {p.koreksiTerlihat.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                      <Link href={`/insentif/ritase/${x.ritase_id}`} className="font-medium text-primary underline underline-offset-2">{x.nomor}</Link>
                      <span className="text-gray-500"> · {x.jenis === "BATAL" ? "Pembatalan" : "Perubahan"} · {x.site} · {x.unit}</span>
                      <p className="text-xs text-gray-500">Ritase {tanggal(x.tanggal_asli)}{x.tanggal && tanggal(x.tanggal) !== tanggal(x.tanggal_asli) ? ` → ${tanggal(x.tanggal)}` : ""}</p>
                    </div>
                    <Lencana status="DIAJUKAN" />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">{p.koreksiMenunggu ? "Koreksi yang menunggu berada di site di luar cakupan Anda." : "Tidak ada koreksi yang menunggu."}</p>}
            {p.koreksiMenunggu > p.koreksiTerlihat.length && p.koreksiTerlihat.length > 0 && (
              <p className="mt-3 text-xs text-gray-500">{angka(p.koreksiMenunggu - p.koreksiTerlihat.length)} koreksi lain berada di site di luar cakupan Anda.</p>
            )}
          </Kartu>

          <Kartu judul="Riwayat penutupan" id="penutupan">
            {p.penutupan.length ? (
              <ul className="space-y-4">
                {p.penutupan.map((t) => (
                  <li key={t.id} className="rounded-xl border border-gray-200 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{t.nomor}</p>
                      <Lencana status={t.status} />
                    </div>
                    <p className="mt-1 text-gray-600">Alasan: {t.alasan}</p>
                    <p className="mt-2 text-xs text-gray-500">Diajukan {t.pembuat} · {waktu(t.dibuat_pada)}{t.pemutus ? ` · diputus ${t.pemutus} · ${waktu(t.diputus_pada)}` : ""}</p>
                    {t.catatan_putusan && <p className="mt-1 text-xs text-gray-600">Catatan keputusan: {t.catatan_putusan}</p>}
                    {t.status === "DIAJUKAN" && p.koreksiMenunggu > 0 && (
                      <div className="mt-3"><Info>Masih ada {angka(p.koreksiMenunggu)} koreksi ritase yang menunggu di periode ini. Penutupan baru bisa disetujui setelah semuanya diputus.</Info></div>
                    )}
                    {t.status === "DIAJUKAN" && <div className="mt-3"><KotakPutusan aksi={aksiPutusTutupPeriode} id={t.id} boleh={t.bolehPutus} alasan={t.alasanPutus} /></div>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">Belum pernah diajukan untuk ditutup.</p>}
          </Kartu>
        </div>

        <div className="space-y-6">
          <Kartu judul="Dampak penutupan">
            <div className="space-y-3">
              {!p.kaitan.dikenali
                ? <Info>Pengaturan kaitan periode tidak dikenali, sehingga ritase di periode tertutup diperlakukan terkunci. Minta Admin memeriksa halaman Pengaturan.</Info>
                : terkunci
                  ? <Info>Sesuai Pengaturan: setelah ditutup, ritase bertanggal di periode ini tidak bisa dicatat baru atau dikoreksi.</Info>
                  : <Tertunda kode="Q-INC">Kaitan ritase dengan periode tertutup belum ditetapkan. Menutup periode saat ini hanya menandai statusnya; ritase tetap bisa dicatat dan dikoreksi.</Tertunda>}
              <p className="text-sm text-gray-600">Periode yang sudah ditutup tidak bisa dibuka lagi.</p>
            </div>
          </Kartu>

          {p.bolehAjukanTutup ? (
            <Kartu judul="Ajukan penutupan">
              <FormAksi aksi={aksiAjukanTutupPeriode} className="space-y-4"
                konfirmasi={`Ajukan penutupan periode ${p.kode}? Setelah disetujui orang lain, periode tidak bisa dibuka lagi.`}>
                <input type="hidden" name="periodeId" value={p.id} />
                {p.koreksiMenunggu > 0 && <Info>Masih ada {angka(p.koreksiMenunggu)} koreksi ritase yang menunggu. Penutupan bisa diajukan, tetapi baru bisa disetujui setelah semuanya diputus.</Info>}
                <AreaTeks label="Alasan penutupan" name="alasan" wajib rows={2} maxLength={500} />
                <TombolKirim gaya="garis">Ajukan penutupan</TombolKirim>
              </FormAksi>
            </Kartu>
          ) : p.status === "PERSIAPAN" && p.alasanTidakBisaTutup && (
            <Info>{p.alasanTidakBisaTutup}</Info>
          )}
        </div>
      </div>
    </>
  );
}
