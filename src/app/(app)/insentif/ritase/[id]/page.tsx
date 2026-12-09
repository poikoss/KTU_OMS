import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { angka, hariIni, tanggal, waktu } from "@/lib/format";
import { detailRitase, type DriverPilihan } from "@/lib/services/insentif";
import { pilihanDriver } from "@/lib/services/master";
import { aksiAjukanKoreksiRitase, aksiPutusKoreksiRitase } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { KotakPutusan } from "@/components/putusan";
import { Info, JudulHalaman, Kartu, Lencana, Rincian, Tertunda } from "@/components/ui";

export const metadata = { title: "Ritase" };

const tglIso = (d: string | Date) => new Date(d).toLocaleDateString("en-CA");
const jam = (v: unknown) => (v === null || v === undefined ? "—" : angka(v as number));

export default async function DetailRitase({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { d } = await muat("insentif.lihat", async (k) => {
    const r = await detailRitase(k, id);
    return r && { r, driver: (r.bolehAjukan ? await pilihanDriver(k) : []) as DriverPilihan[] };
  });
  if (!d) notFound();
  const { r, driver } = d;
  const hari = hariIni();
  const opsiDriver = driver.map((x) => ({ nilai: x.id, label: [x.nama, x.nomor_karyawan, x.jabatan].filter(Boolean).join(" · ") }));

  return (
    <>
      <JudulHalaman judul={`Ritase ${tanggal(r.tanggal)}`} sub={`${r.driver ?? "—"} · ${r.site}`} kembali={{ href: "/insentif", label: "Insentif Driver" }} />
      <div className="mb-6 space-y-3">
        {sp.pesan === "diajukan" && <Info nada="baik">Koreksi diajukan dan menunggu persetujuan orang lain. Ritase asli tetap berlaku sampai disetujui.</Info>}
        {sp.pesan === "diputus" && <Info nada="baik">Keputusan koreksi tersimpan.</Info>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Kartu judul="Catatan ritase" aksi={<Lencana status={r.status_ritase} />}>
            <Rincian data={[
              ["Tanggal", tanggal(r.tanggal)], ["Site", r.site],
              ["Periode insentif", r.periode
                ? <span className="inline-flex flex-wrap items-center gap-2"><Link href={`/insentif/periode/${r.periode.id}`} className="font-medium text-primary underline underline-offset-2">{r.periode.kode}</Link><Lencana status={r.periode.status} /></span>
                : <span className="text-gray-500">Belum masuk periode mana pun</span>],
              ["Driver", <>{r.driver ?? "—"}{r.nomor_karyawan && <span className="block text-xs text-gray-500">{r.nomor_karyawan}</span>}</>],
              ["Unit", r.unit], ["Jumlah rit", angka(r.jumlah_rit)], ["Jam kerja", jam(r.jam_kerja)], ["Catatan", r.catatan ?? "—"],
              ["Dicatat oleh", <>{r.pencatat}<span className="block text-xs text-gray-500">{waktu(r.dibuat_pada)}</span></>],
            ]} />
            {r.menggantikan_id && <p className="mt-4 text-sm"><Link href={`/insentif/ritase/${r.menggantikan_id}`} className="font-medium text-primary underline underline-offset-2">Menggantikan ritase sebelumnya →</Link></p>}
            {r.pengganti_id && <p className="mt-4 text-sm"><Link href={`/insentif/ritase/${r.pengganti_id}`} className="font-medium text-primary underline underline-offset-2">Lihat ritase pengganti →</Link></p>}
          </Kartu>

          <Kartu judul="Riwayat koreksi" id="koreksi">
            {r.koreksi.length ? (
              <ul className="space-y-4">
                {r.koreksi.map((x) => (
                  <li key={x.id} className="rounded-xl border border-gray-200 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{x.nomor} <span className="font-normal text-gray-500">· {x.jenis === "BATAL" ? "Pembatalan" : "Perubahan"}</span></p>
                      <Lencana status={x.status} />
                    </div>
                    <p className="mt-1 text-gray-600">Alasan: {x.alasan}</p>
                    {x.jenis === "UBAH" && (
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead><tr className="text-left text-gray-500"><th className="py-1 pr-3 font-medium">Isian</th><th className="py-1 pr-3 font-medium">Sebelum</th><th className="py-1 font-medium">Diajukan</th></tr></thead>
                          <tbody className="divide-y divide-gray-100">
                            {([
                              ["Tanggal", tanggal(r.tanggal), tanggal(x.tanggal)], ["Driver", r.driver ?? "—", x.driver ?? "—"], ["Unit", r.unit, x.unit],
                              ["Jumlah rit", angka(r.jumlah_rit), angka(x.jumlah_rit)], ["Jam kerja", jam(r.jam_kerja), jam(x.jam_kerja)], ["Catatan", r.catatan ?? "—", x.catatan ?? "—"],
                            ] as [string, string, string][]).map(([l, a, b]) => (
                              <tr key={l} className={a !== b ? "font-semibold text-primary" : "text-gray-600"}><td className="py-1 pr-3">{l}</td><td className="py-1 pr-3">{a}</td><td className="py-1">{b}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {x.jenis === "UBAH" && x.periode_tujuan && x.periode_tujuan !== r.periode?.kode && (
                      <p className="mt-2 text-xs text-gray-600">Tanggal baru masuk periode <span className="font-semibold">{x.periode_tujuan}</span>{r.periode ? ` (sebelumnya ${r.periode.kode})` : ""}.</p>
                    )}
                    <p className="mt-2 text-xs text-gray-500">Diajukan {x.pembuat} · {waktu(x.dibuat_pada)}{x.pemutus ? ` · diputus ${x.pemutus} · ${waktu(x.diputus_pada)}` : ""}</p>
                    {x.catatan_putusan && <p className="mt-1 text-xs text-gray-600">Catatan keputusan: {x.catatan_putusan}</p>}
                    {x.status === "DIAJUKAN" && x.terkunci && <div className="mt-3"><Info>Periode insentif {x.terkunci} sudah ditutup; koreksi ini hanya bisa ditolak.</Info></div>}
                    {x.status === "DIAJUKAN" && <div className="mt-3"><KotakPutusan aksi={aksiPutusKoreksiRitase} id={x.id} boleh={x.bolehPutus} alasan={x.alasanPutus} /></div>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">Belum pernah dikoreksi.</p>}
          </Kartu>
        </div>

        <div className="space-y-6">
          {r.bolehAjukan ? (
            <Kartu judul="Ajukan koreksi">
              <div className="mb-4 space-y-3">
                <p className="text-sm text-gray-600">Ritase asli tidak diubah. Koreksi berlaku setelah disetujui orang lain; site tidak bisa dikoreksi.</p>
                {r.batasHari === null
                  ? <Tertunda kode="Q-INC">Batas waktu koreksi belum ditetapkan; koreksi bisa diajukan kapan saja.</Tertunda>
                  : <Info>Koreksi bisa diajukan sampai {r.batasHari} hari sejak tanggal ritase. Ritase ini berumur {r.umurHari} hari.</Info>}
              </div>
              <details className="rounded-xl border border-gray-200">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-gray-700">Ubah nilai ritase</summary>
                <FormAksi aksi={aksiAjukanKoreksiRitase} className="space-y-4 border-t border-gray-100 p-4" konfirmasi="Ajukan perubahan ritase ini untuk persetujuan?">
                  <input type="hidden" name="ritaseId" value={r.id} />
                  <input type="hidden" name="jenis" value="UBAH" />
                  <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={tglIso(r.tanggal)} max={hari} />
                  <Pilihan label="Driver" name="driverKaryawanId" wajib defaultValue={r.driver_karyawan_id ?? ""} kosong="— Pilih driver —" opsi={opsiDriver} />
                  <Isian label="Unit" name="unit" wajib maxLength={40} defaultValue={r.unit} />
                  <div className="grid grid-cols-2 gap-4">
                    <Isian label="Jumlah rit" name="jumlahRit" type="number" inputMode="numeric" wajib min={0} max={200} step={1} defaultValue={r.jumlah_rit} />
                    <Isian label="Jam kerja" name="jamKerja" type="number" inputMode="decimal" min={0} max={24} step="0.25" defaultValue={r.jam_kerja ?? ""} />
                  </div>
                  <AreaTeks label="Catatan" name="catatan" rows={2} maxLength={500} defaultValue={r.catatan ?? ""} />
                  <AreaTeks label="Alasan koreksi" name="alasan" wajib rows={2} maxLength={500} />
                  <TombolKirim gaya="garis">Ajukan perubahan</TombolKirim>
                </FormAksi>
              </details>
              <details className="mt-3 rounded-xl border border-gray-200">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-gray-700">Batalkan ritase</summary>
                <FormAksi aksi={aksiAjukanKoreksiRitase} className="space-y-4 border-t border-gray-100 p-4" konfirmasi="Ajukan pembatalan ritase ini untuk persetujuan?">
                  <input type="hidden" name="ritaseId" value={r.id} />
                  <input type="hidden" name="jenis" value="BATAL" />
                  <AreaTeks label="Alasan pembatalan" name="alasan" wajib rows={2} maxLength={500} />
                  <TombolKirim gaya="bahaya">Ajukan pembatalan</TombolKirim>
                </FormAksi>
              </details>
            </Kartu>
          ) : r.status_ritase === "BERLAKU" && r.terkunci ? (
            <Info>Periode insentif {r.terkunci} sudah ditutup; ritase di dalamnya tidak bisa dikoreksi.</Info>
          ) : r.status_ritase === "BERLAKU" && r.lewatBatas ? (
            <Info>{r.batasHari === -1
              ? "Koreksi tidak bisa diajukan: pengaturan batas waktu koreksi tidak dikenali. Hubungi Admin."
              : `Batas pengajuan koreksi (${r.batasHari} hari sejak tanggal ritase) sudah lewat; ritase ini berumur ${r.umurHari} hari.`}</Info>
          ) : r.status_ritase === "BERLAKU" ? null : (
            <Info>{r.status_ritase === "KOREKSI_DIAJUKAN" ? "Ada koreksi yang menunggu persetujuan." : r.status_ritase === "DIGANTI" ? "Ritase ini sudah diganti; koreksi ritase penggantinya bila perlu." : "Ritase ini sudah dibatalkan."}</Info>
          )}
        </div>
      </div>
    </>
  );
}
