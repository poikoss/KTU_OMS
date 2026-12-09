import Link from "next/link";
import { wajibMasuk } from "@/lib/auth";
import { DAFTAR_JENIS, JENIS_IMPOR, jenisSah } from "@/lib/impor/jenis";
import { ATURAN_UMUM } from "@/lib/impor/templat";
import { MAKS_UKURAN } from "@/lib/impor/berkas";
import { aksiUnggahImpor } from "@/app/aksi/impor";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { JudulHalaman, Kartu, Tertunda, cx, kelasTombol } from "@/components/ui";

export const metadata = { title: "Unggah berkas impor" };

export default async function UnggahImpor({ searchParams }: { searchParams: Promise<{ jenis?: string }> }) {
  await wajibMasuk("impor");
  const sp = await searchParams;
  // Jenis dipilih lewat URL (bukan <select>) agar tetap terpilih walau formulir direset setelah unggahan ditolak.
  const jenis = jenisSah(sp.jenis) ? sp.jenis : null;
  const def = jenis ? JENIS_IMPOR[jenis] : null;
  return (
    <>
      <JudulHalaman judul="Unggah berkas impor" kembali={{ href: "/admin/impor", label: "Impor Data" }}
        sub="Unggahan hanya disimpan di area tunggu untuk diperiksa. Data induk belum berubah sampai Anda mengonfirmasi batch." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Kartu judul="1. Pilih jenis data">
          <nav aria-label="Jenis data" className="flex flex-wrap gap-2">
            {DAFTAR_JENIS.map((j) => (
              <Link key={j} href={`/admin/impor/baru?jenis=${j}`} aria-current={j === jenis ? "page" : undefined}
                className={cx("inline-flex items-center rounded-full px-4 py-2 text-sm font-medium transition-colors", j === jenis ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>
                {JENIS_IMPOR[j].label}
              </Link>
            ))}
          </nav>
          {jenis && def ? (
            <div className="mt-6 border-t border-gray-100 pt-6">
              <h3 className="mb-1 font-semibold text-primary">2. Unggah berkas {def.label.toLowerCase()}</h3>
              <p className="mb-4 text-sm text-gray-600">{def.ket}</p>
              <FormAksi aksi={aksiUnggahImpor} className="space-y-5">
                <input type="hidden" name="jenis" value={jenis} />
                <Isian label="Berkas .xlsx atau .csv" name="berkas" type="file" wajib accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  petunjuk={`Maks ${MAKS_UKURAN / 1024 / 1024} MB dan 5.000 baris. Berkas bermakro, berpassword, atau .xls lama ditolak.`} />
                <TombolKirim><i className="ri-upload-2-line" aria-hidden />Unggah & periksa</TombolKirim>
              </FormAksi>
            </div>
          ) : <p className="mt-4 text-sm text-gray-600">Pilih jenis data untuk melihat templat dan formulir unggah.</p>}
        </Kartu>
        <Kartu judul={def ? `Templat ${def.label.toLowerCase()}` : "Format berkas"}>
          <Tertunda kode="Format resmi">Format workbook resmi KTU belum ditetapkan. Gunakan templat KTU-OMS; judul kolom harus sama persis.</Tertunda>
          {jenis && def && (
            <>
              <div className="mt-5 flex flex-wrap gap-2">
                {/* <a> biasa: unduhan tercatat di audit, jangan di-prefetch. */}
                <a href={`/api/impor/templat/${jenis}?format=xlsx`} className={kelasTombol("garis")} download><i className="ri-file-excel-2-line" aria-hidden />Templat .xlsx</a>
                <a href={`/api/impor/templat/${jenis}?format=csv`} className={kelasTombol("halus")} download><i className="ri-file-text-line" aria-hidden />Templat .csv</a>
              </div>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-gray-500"><tr><th className="py-1 pr-3 font-medium">Kolom</th><th className="py-1 pr-3 font-medium">Wajib</th><th className="py-1 font-medium">Aturan</th></tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {def.kolom.map((c) => (
                      <tr key={c.kunci}><td className="py-2 pr-3 align-top font-mono text-xs">{c.kunci}</td><td className="py-2 pr-3 align-top">{c.wajib ? "Ya" : "—"}</td><td className="py-2 text-gray-600">{c.ket}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <h3 className="mb-2 mt-6 text-sm font-semibold text-gray-800">Aturan umum</h3>
          <ul className="space-y-2 text-sm text-gray-700">
            {ATURAN_UMUM.map((a) => <li key={a} className="flex gap-2"><i className="ri-checkbox-circle-line mt-0.5 text-gray-400" aria-hidden />{a}</li>)}
          </ul>
        </Kartu>
      </div>
    </>
  );
}
