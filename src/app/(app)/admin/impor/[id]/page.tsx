import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { angka, waktu } from "@/lib/format";
import { JENIS_IMPOR, type JenisImpor } from "@/lib/impor/jenis";
import { PER_HALAMAN_IMPOR, STATUS_BATCH, TAB_BARIS, barisBatch, detailBatch } from "@/lib/services/impor";
import { aksiBatalkanImpor, aksiKonfirmasiImpor } from "@/app/aksi/impor";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { Daftar, Info, JudulHalaman, Kartu, Kosong, Lencana, Rincian, Statistik, cx, kelasTombol } from "@/components/ui";

export const metadata = { title: "Batch impor" };
type Tab = keyof typeof TAB_BARIS;
type Baris = { nomor_baris: number; mentah: Record<string, string>; data: Record<string, unknown> | null; status: string; kesalahan: string[]; hasil_id: string | null; hasil_ref: string | null };
const HALAMAN_HASIL: Record<JenisImpor, string> = {
  barang: "/data-induk/barang/", site: "/data-induk/site/", gudang: "/data-induk/gudang/", satuan: "/data-induk/satuan/", kategori: "/data-induk/kategori/", vendor: "/pembelian/vendor/",
};

export default async function DetailImpor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; hal?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { d } = await muat("impor", async (k) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const b = await detailBatch(k, id);
    if (!b) return null;
    const bawaan: Tab = b.status === "DIIMPOR" ? "berhasil" : b.status === "GAGAL" ? "gagal" : b.jumlah_valid > 0 ? "pratinjau" : "karantina";
    const tab: Tab = sp.tab && sp.tab in TAB_BARIS ? (sp.tab as Tab) : bawaan;
    return { b, tab, rows: await barisBatch(k, id, tab, Number(sp.hal) || 1) };
  });
  if (!d) notFound();
  const { b, tab, rows } = d;
  const jenis = b.jenis as JenisImpor, def = JENIS_IMPOR[jenis];
  const menunggu = b.status === "TERVALIDASI";
  const jumlahTab: Record<Tab, number> = { pratinjau: b.status === "DIIMPOR" ? 0 : b.jumlah_valid - (b.status === "GAGAL" ? b.jumlah_gagal : 0), karantina: b.jumlah_karantina, berhasil: b.jumlah_berhasil, gagal: b.jumlah_gagal };
  const labelTab: Record<Tab, string> = { pratinjau: "Pratinjau (valid)", karantina: "Karantina", berhasil: "Hasil: berhasil", gagal: "Hasil: gagal" };
  const tautan = (t: Tab, hal = 1) => `/admin/impor/${b.id}?tab=${t}${hal > 1 ? `&hal=${hal}` : ""}`;

  return (
    <>
      <JudulHalaman judul={b.nomor} kembali={{ href: "/admin/impor", label: "Impor Data" }}
        sub={<span className="flex flex-wrap items-center gap-2">Impor {def.label.toLowerCase()} · <span className="break-all">{b.nama_file}</span> <Lencana status={b.status} label={STATUS_BATCH[b.status as keyof typeof STATUS_BATCH]} /></span>} />

      <div className="mb-6">
        {menunggu && <Info>Belum ada data yang tersimpan. Periksa pratinjau dan karantina, lalu konfirmasi. Hanya baris valid yang akan diterapkan.</Info>}
        {b.status === "DIIMPOR" && <Info nada="baik">{angka(b.jumlah_berhasil)} {def.label.toLowerCase()} baru tersimpan oleh {b.pemroses}, {waktu(b.diproses_pada)}. {angka(b.jumlah_karantina)} baris karantina tidak ikut diimpor.</Info>}
        {b.status === "GAGAL" && <Info nada="bahaya">{b.catatan_hasil}</Info>}
        {b.status === "DIBATALKAN" && <Info>{b.catatan_hasil} ({b.pemroses}, {waktu(b.diproses_pada)}). Tidak ada data yang diimpor.</Info>}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Statistik label="Baris data" nilai={angka(b.jumlah_baris)} ikon="ri-file-list-3-line" />
        <Statistik label="Valid" nilai={angka(b.jumlah_valid)} ikon="ri-checkbox-circle-line" href={tautan("pratinjau")} />
        <Statistik label="Karantina" nilai={angka(b.jumlah_karantina)} ikon="ri-error-warning-line" href={tautan("karantina")} />
        <Statistik label={b.status === "GAGAL" ? "Gagal diterapkan" : "Berhasil diimpor"} nilai={angka(b.status === "GAGAL" ? b.jumlah_gagal : b.jumlah_berhasil)}
          ikon={b.status === "GAGAL" ? "ri-close-circle-line" : "ri-database-2-line"} aksen={b.status === "DIIMPOR"} href={b.status === "GAGAL" ? tautan("gagal") : b.status === "DIIMPOR" ? tautan("berhasil") : undefined} />
      </div>

      {menunggu && (
        <Kartu judul="Konfirmasi impor" className="mb-6">
          {b.jumlah_valid > 0 ? (
            <FormAksi aksi={aksiKonfirmasiImpor} className="space-y-4"
              konfirmasi={`Impor ${b.jumlah_valid} ${def.label.toLowerCase()} baru dari ${b.nomor}? Batch hanya bisa diproses sekali.`}>
              <input type="hidden" name="id" value={b.id} />
              <p className="text-sm text-gray-700"><b>{angka(b.jumlah_valid)}</b> baris valid akan ditambahkan sebagai {def.label.toLowerCase()} baru lewat aturan Data Induk yang sama dengan formulir.
                {b.jumlah_karantina > 0 && <> <b>{angka(b.jumlah_karantina)}</b> baris karantina <b>tidak</b> ikut diimpor.</>} Data yang sudah ada tidak diubah. Bila satu saja baris gagal saat diterapkan, seluruh impor dibatalkan dan tidak ada yang tersimpan.</p>
              <label className="flex items-start gap-3 text-sm text-gray-700">
                <input type="checkbox" name="yakin" value="1" required className="mt-1 accent-[var(--color-primary)]" />
                <span>Saya sudah memeriksa pratinjau dan karantina.</span>
              </label>
              <div className="flex flex-wrap gap-3"><TombolKirim><i className="ri-check-double-line" aria-hidden />Konfirmasi & impor {angka(b.jumlah_valid)} baris</TombolKirim></div>
            </FormAksi>
          ) : <p className="text-sm text-gray-700">Semua baris ada di karantina, jadi tidak ada yang bisa diimpor. Unduh laporan kesalahan, perbaiki berkas, lalu unggah ulang.</p>}
          <details className="group mt-5 rounded-xl border border-gray-200">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-gray-700">Batalkan batch ini<i className="ri-arrow-down-s-line text-lg transition-transform group-open:rotate-180" aria-hidden /></summary>
            <FormAksi aksi={aksiBatalkanImpor} className="space-y-3 border-t border-gray-100 p-4" konfirmasi="Batalkan batch ini? Tidak ada data yang akan diimpor.">
              <input type="hidden" name="id" value={b.id} />
              <AreaTeks label="Alasan pembatalan" name="alasan" wajib minLength={5} maxLength={500} />
              <TombolKirim gaya="garis">Batalkan batch</TombolKirim>
            </FormAksi>
          </details>
        </Kartu>
      )}

      <nav aria-label="Baris batch" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(Object.keys(TAB_BARIS) as Tab[]).filter((t) => t === tab || jumlahTab[t] > 0 || t === "pratinjau" || t === "karantina").map((t) => (
          <Link key={t} href={tautan(t)} aria-current={t === tab ? "page" : undefined}
            className={cx("inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors", t === tab ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>
            {labelTab[t]}<span className={cx("rounded-full px-2 text-xs", t === tab ? "bg-white/20" : "bg-white")}>{angka(Math.max(0, jumlahTab[t]))}</span>
          </Link>
        ))}
        {(b.jumlah_karantina > 0 || b.jumlah_gagal > 0) && (
          <a href={`/api/impor/${b.id}/kesalahan`} download className={cx(kelasTombol("garis"), "shrink-0 sm:ml-auto")}><i className="ri-download-2-line" aria-hidden />Laporan kesalahan (CSV)</a>
        )}
      </nav>

      <Daftar<Baris> baris={rows.baris as Baris[]} kunci={(r) => String(r.nomor_baris)}
        kolom={[
          { judul: "Baris", isi: (r) => <span className="font-mono text-xs">{r.nomor_baris}</span> },
          ...(tab === "karantina" || tab === "gagal" ? [{ judul: "Kesalahan", lebar: "min-w-64", isi: (r: Baris) => (
            <ul className="space-y-1 text-sm text-ktu-red-800">{r.kesalahan.map((e) => <li key={e} className="flex gap-1.5"><i className="ri-error-warning-line mt-0.5" aria-hidden />{e}</li>)}</ul>) }] : []),
          ...(tab === "berhasil" ? [{ judul: "Dibuat", isi: (r: Baris) => r.hasil_id ? <Link href={HALAMAN_HASIL[jenis] + r.hasil_id} className="font-medium text-primary hover:underline">{r.hasil_ref}</Link> : "—" }] : []),
          ...def.kolom.map((c, i) => ({
            judul: c.kunci, kanan: c.jenis === "angka", sembunyiHp: i > 2, lebar: c.kunci === "nama" ? "min-w-40" : undefined,
            isi: (r: Baris) => { const v = r.mentah[c.kunci]; return v === undefined || v === "" ? <span className="text-gray-400">—</span> : <span className="break-words">{v}</span>; },
          })),
        ]}
        kosong={<Kosong judul={tab === "karantina" ? "Tidak ada baris di karantina" : tab === "pratinjau" ? "Tidak ada baris valid" : "Tidak ada baris"} ikon="ri-inbox-line" />} />
      {(rows.hal > 1 || rows.adaBerikutnya) && (
        <nav aria-label="Halaman" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
          <span>Halaman {rows.hal} · {PER_HALAMAN_IMPOR} baris per halaman</span>
          <div className="flex gap-2">
            {rows.hal > 1 && <Link href={tautan(tab, rows.hal - 1)} className={kelasTombol("garis")} rel="prev"><i className="ri-arrow-left-s-line" aria-hidden />Sebelumnya</Link>}
            {rows.adaBerikutnya && <Link href={tautan(tab, rows.hal + 1)} className={kelasTombol("garis")} rel="next">Berikutnya<i className="ri-arrow-right-s-line" aria-hidden /></Link>}
          </div>
        </nav>
      )}

      <Kartu judul="Berkas & jejak" className="mt-8"
        aksi={<a href={`/api/impor/${b.id}/asli`} download className={kelasTombol("halus")}><i className="ri-file-download-line" aria-hidden />Berkas asli</a>}>
        <Rincian data={[
          ["Nama berkas", <span key="n" className="break-all">{b.nama_file}</span>],
          ["Format", `${b.format}${b.lembar ? ` · sheet "${b.lembar}"` : ""} · ${angka(Math.ceil(b.ukuran / 1024))} KB`],
          ["SHA-256", <span key="s" className="break-all font-mono text-xs">{b.sha256}</span>],
          ["Diunggah", `${b.pengunggah}, ${waktu(b.diunggah_pada)}`],
          ["Diproses", b.pemroses ? `${b.pemroses}, ${waktu(b.diproses_pada)}` : "—"],
          ["Jejak audit", <Link key="a" href={`/admin/audit?modul=impor&cari=${b.id}`} className="text-primary hover:underline">Lihat catatan impor</Link>],
        ]} />
      </Kartu>
    </>
  );
}
