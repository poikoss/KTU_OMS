import Link from "next/link";
import { muat } from "@/lib/halaman";
import { punya } from "@/lib/izin";
import { angka, hariIni, tanggal, waktu } from "@/lib/format";
import { daftarAturan, daftarPeriode, daftarRitase, PERHITUNGAN_AKTIF } from "@/lib/services/insentif";
import { aksiAjukanAturan, aksiBuatPeriode, aksiPutusAturan } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, Isian, TombolKirim } from "@/components/form";
import { KotakPutusan } from "@/components/putusan";
import { Saring, SaringTanggal } from "@/components/saring";
import { Daftar, Info, JudulHalaman, Kartu, Kosong, Lencana, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Insentif Driver" };

const TGL = /^\d{4}-\d{2}-\d{2}$/;

export default async function Insentif({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string }> }) {
  const sp = await searchParams;
  const hari = hariIni();
  // Saringan tidak sah diabaikan dan diberitahukan, tidak ditebak.
  const awalBulan = `${hari.slice(0, 8)}01`;
  const peringatan: string[] = [];
  let dari = awalBulan, sampai = hari;
  if (sp.dari) { if (TGL.test(sp.dari)) dari = sp.dari; else peringatan.push("Tanggal awal pada saringan tidak dikenali."); }
  if (sp.sampai) { if (TGL.test(sp.sampai)) sampai = sp.sampai; else peringatan.push("Tanggal akhir pada saringan tidak dikenali."); }
  if (sampai < dari) { peringatan.push("Tanggal akhir sebelum tanggal awal."); dari = awalBulan; sampai = hari; }
  if (peringatan.length) peringatan.push("Ditampilkan bulan ini.");

  const { u, d } = await muat("insentif.lihat", async (k) => ({
    ritase: await daftarRitase(k, { dari, sampai }),
    periode: await daftarPeriode(k),
    aturan: await daftarAturan(k),
  }));
  // Ritase yang dibatalkan/diganti lewat koreksi yang disetujui tidak dihitung (penggantinya yang dihitung).
  const berlaku = d.ritase.filter((r) => r.status_ritase === "BERLAKU" || r.status_ritase === "KOREKSI_DIAJUKAN");
  const totalRit = berlaku.reduce((a, r) => a + Number(r.jumlah_rit), 0);
  const kelola = punya(u, "konfigurasi.kelola");

  return (
    <>
      <JudulHalaman judul="Insentif Driver" sub="Pencatatan ritase driver, periode, dan versi aturan insentif."
        aksi={punya(u, "ritase.buat") && <TombolLink href="/insentif/ritase/baru" ikon="ri-add-line">Catat ritase</TombolLink>} />

      {!PERHITUNGAN_AKTIF && (
        <div className="mb-6">
          <Tertunda kode="Q-INC">
            Perhitungan insentif <strong>belum aktif</strong>. Tarif, target, rumus, identitas driver, dan pengecualian belum divalidasi.
            Halaman ini hanya mencatat ritase dan menyimpan versi aturan; tidak ada nilai insentif yang dihitung atau ditampilkan.
          </Tertunda>
        </div>
      )}

      <section aria-labelledby="judul-ritase" className="mb-8">
        <h2 id="judul-ritase" className="mb-3 text-lg font-semibold text-primary">Ritase</h2>
        <Saring aksi="/insentif">
          <SaringTanggal name="dari" label="Dari tanggal" nilai={dari} />
          <SaringTanggal name="sampai" label="Sampai tanggal" nilai={sampai} />
        </Saring>
        {peringatan.length > 0 && <div className="mb-4"><Info>{peringatan.join(" ")}</Info></div>}
        <p className="mb-3 text-sm text-gray-600">
          {tanggal(dari)} – {tanggal(sampai)}: <strong>{angka(berlaku.length)}</strong> catatan berlaku, total <strong>{angka(totalRit)}</strong> rit
          {d.ritase.length > berlaku.length && <> ({angka(d.ritase.length - berlaku.length)} dibatalkan/diganti tidak dihitung)</>}.
          {d.ritase.length >= 500 && " Ditampilkan 500 catatan terbaru; persempit tanggal untuk melihat sisanya."}
        </p>
        <Daftar baris={d.ritase} kunci={(r) => r.id} href={(r) => `/insentif/ritase/${r.id}`}
          kolom={[
            { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
            { judul: "Status", isi: (r) => <Lencana status={r.status_ritase} /> },
            { judul: "Site", isi: (r) => r.site },
            { judul: "Driver", lebar: "min-w-48", isi: (r) => <>{r.driver ?? "—"}{r.nomor_karyawan && <span className="block text-xs text-gray-500">{r.nomor_karyawan}</span>}</> },
            { judul: "Unit", isi: (r) => r.unit },
            { judul: "Rit", kanan: true, isi: (r) => angka(r.jumlah_rit) },
            { judul: "Jam kerja", kanan: true, sembunyiHp: true, isi: (r) => (r.jam_kerja === null ? "—" : angka(r.jam_kerja)) },
            { judul: "Dicatat oleh", sembunyiHp: true, isi: (r) => <>{r.pencatat}<span className="block text-xs text-gray-500">{waktu(r.dibuat_pada)}</span></> },
            { judul: "Catatan", sembunyiHp: true, isi: (r) => r.catatan ?? "—" },
          ]}
          kosong={<Kosong judul="Belum ada ritase pada rentang ini" ikon="ri-steering-2-line"
            aksi={punya(u, "ritase.buat") ? <TombolLink href="/insentif/ritase/baru" ikon="ri-add-line">Catat ritase</TombolLink> : undefined} />} />
        <p className="mt-3 text-xs text-gray-500">Ritase yang sudah dicatat tidak diubah atau dihapus. Salah catat dikoreksi lewat halaman ritase (batalkan atau ubah), berlaku setelah disetujui orang lain.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Kartu judul="Periode insentif" id="periode">
          {d.periode.length ? (
            <ul className="divide-y divide-gray-100">
              {d.periode.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <Link href={`/insentif/periode/${p.id}`} className="font-medium text-primary underline-offset-2 hover:underline">{p.kode}</Link>
                    <p className="text-gray-500">{tanggal(p.mulai)} – {tanggal(p.selesai)}</p>
                    {(Number(p.koreksi_menunggu) > 0 || p.penutupan_diajukan) && (
                      <p className="text-xs text-amber-800">{[Number(p.koreksi_menunggu) > 0 && `${p.koreksi_menunggu} koreksi menunggu`, p.penutupan_diajukan && "penutupan diajukan"].filter(Boolean).join(" · ")}</p>
                    )}
                  </div>
                  <Lencana status={p.status} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-gray-500">Belum ada periode.</p>}
          {kelola && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-primary">Buat periode</summary>
              <FormAksi aksi={aksiBuatPeriode} className="mt-3" kosongkanSetelahBerhasil>
                <Isian label="Kode periode" name="kode" wajib maxLength={20} placeholder="mis. 2027-01" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Isian label="Mulai" name="mulai" type="date" wajib />
                  <Isian label="Selesai" name="selesai" type="date" wajib />
                </div>
                <TombolKirim gaya="garis">Simpan periode</TombolKirim>
              </FormAksi>
            </details>
          )}
        </Kartu>

        <Kartu judul="Versi aturan" id="aturan">
          <p className="mb-3 text-sm text-gray-600">Versi yang disetujui belum dipakai untuk menghitung apa pun selama perhitungan belum aktif.</p>
          {d.aturan.length ? (
            <ul className="space-y-4">
              {d.aturan.map((a) => (
                <li key={a.id} className="rounded-xl border border-gray-200 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{a.kode_aturan} <span className="font-normal text-gray-500">v{a.versi} · {a.cakupan}</span></p>
                    <Lencana status={a.status} />
                  </div>
                  <p className="mt-1 text-gray-600">Berlaku {tanggal(a.berlaku_mulai)}{a.berlaku_sampai ? ` – ${tanggal(a.berlaku_sampai)}` : " dan seterusnya"}</p>
                  <p className="mt-1 text-gray-600">Alasan: {a.alasan}</p>
                  <p className="mt-1 text-xs text-gray-500">Diajukan {a.pembuat} · {waktu(a.dibuat_pada)}{a.pemutus ? ` · diputus ${a.pemutus}` : ""}</p>
                  {a.nilai === null
                    ? <p className="mt-2 text-xs text-gray-500">Nilai aturan disembunyikan (butuh izin melihat harga & nilai).</p>
                    : <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs">{JSON.stringify(a.nilai, null, 2)}</pre>}
                  {a.status === "DIAJUKAN" && <div className="mt-3"><KotakPutusan aksi={aksiPutusAturan} id={a.id} boleh={a.bolehPutus} alasan={a.alasanPutus} /></div>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-gray-500">Belum ada versi aturan.</p>}
          {kelola && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-primary">Ajukan versi aturan</summary>
              <div className="mt-3"><Tertunda kode="Q-INC">Isi hanya dengan nilai yang sudah diputuskan KTU. Versi baru wajib disetujui orang lain, tidak boleh berlaku surut, dan isinya tidak bisa diubah setelah diajukan.</Tertunda></div>
              <FormAksi aksi={aksiAjukanAturan} className="mt-3" konfirmasi="Ajukan versi aturan ini? Isinya tidak bisa diubah setelah diajukan.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Isian label="Kode aturan" name="kodeAturan" wajib maxLength={60} />
                  <Isian label="Cakupan" name="cakupan" maxLength={60} placeholder="SEMUA" />
                  <Isian label="Berlaku mulai" name="berlakuMulai" type="date" wajib min={hari} />
                  <Isian label="Berlaku sampai" name="berlakuSampai" type="date" min={hari} />
                </div>
                <AreaTeks label="Nilai aturan (JSON)" name="nilai" wajib rows={4} petunjuk="Format JSON sesuai keputusan KTU." />
                <AreaTeks label="Alasan / rujukan keputusan KTU" name="alasan" wajib rows={2} />
                <TombolKirim gaya="garis">Ajukan untuk persetujuan</TombolKirim>
              </FormAksi>
            </details>
          )}
        </Kartu>
      </div>
    </>
  );
}
