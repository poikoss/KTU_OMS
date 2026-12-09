import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailPO } from "@/lib/services/pembelian";
import { bolehMemutus, punya } from "@/lib/izin";
import { angka, rupiah, tanggal, waktu } from "@/lib/format";
import { Info, JudulHalaman, Kartu, Lencana, Rincian, TombolLink, cx } from "@/components/ui";
import { KotakPutusan } from "@/components/putusan";
import { TombolCetak } from "@/components/cetak";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { aksiPutusFaktur, aksiPutusNota, aksiPutusRetur, aksiPutusRevisi, aksiTutupPO } from "@/app/aksi/pembelian";
import { Logo } from "@/components/merek";

export const metadata = { title: "Purchase Order" };
// Baris data dari database (kolom dinamis; kolom harga sudah dibuang server bila tidak berwenang).
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PESAN: Record<string, string> = {
  revisi: "Revisi diajukan. PO lama tetap berlaku sampai revisi disetujui.",
  terima: "Penerimaan tercatat.", retur: "Retur diajukan untuk persetujuan.", faktur: "Faktur dicatat dan menunggu persetujuan.", nota: "Nota dicatat dan menunggu persetujuan.",
};
const TANDA: Record<string, string> = {
  KELEBIHAN_KIRIM: "Lebih dari sisa pesanan", KURANG_DARI_SJ: "Datang kurang dari SJ vendor", HARGA_BEDA: "Harga beda dari PO", QTY_MELEBIHI_DITERIMA: "Ditagih melebihi yang diterima",
};
const Tanda = ({ t }: { t?: string | null }) => (t ? <>{t.split(",").map((x) => <span key={x} className="mr-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">{TANDA[x] ?? x}</span>)}</> : null);

function Bagian({ id, judul, children, aksi }: { id: string; judul: string; children: React.ReactNode; aksi?: React.ReactNode }) {
  return <Kartu id={id} judul={judul} aksi={aksi} className="kartu-cetak">{children}</Kartu>;
}

export default async function DetailPO({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d: po } = await muat("po.lihat", (k) => detailPO(k, id) as Promise<R | null>);
  if (!po) notFound();
  const harga = punya(u, "harga.lihat");
  const revBerlaku = po.revisi_berlaku ?? 0;
  const revisiIni = (po.revisi as R[]).find((r) => r.revisi_no === revBerlaku);
  const ajuan = (po.revisi as R[]).find((r) => r.status === "DIAJUKAN");
  const versi = (b: R, no: number) => (b.versi as R[]).find((v) => v.revisi_no === no);
  const terbit = po.status === "TERBIT";
  const bolehTutup = bolehMemutus(u, "PO", po.site_tujuan_id, [po.dibuat_oleh]);

  return (
    <>
      <div className="mb-4 hidden items-center justify-between print:flex"><Logo lebar={110} /><p className="text-right text-sm">PT Karya Terang Utama<br />Purchase Order</p></div>
      <JudulHalaman judul={po.nomor} kembali={{ href: "/pembelian/po", label: "Purchase Order" }}
        sub={<>{harga ? po.vendor : "Vendor"} → {po.site}{po.gudang ? ` · ${po.gudang}` : ""}{revBerlaku > 0 && ` · berlaku revisi ${revBerlaku}`}</>}
        status={<Lencana status={po.status} />}
        aksi={<div className="tanpa-cetak flex flex-wrap gap-2">
          {terbit && punya(u, "penerimaan.buat") && <TombolLink href={`/pembelian/po/${id}/terima`} ikon="ri-inbox-archive-line">Terima barang</TombolLink>}
          {["TERBIT", "DITUTUP"].includes(po.status) && punya(u, "faktur.buat") && <TombolLink href={`/pembelian/po/${id}/faktur`} gaya="garis" ikon="ri-bill-line">Catat faktur</TombolLink>}
          {terbit && !ajuan && punya(u, "po.buat") && <TombolLink href={`/pembelian/po/${id}/revisi`} gaya="garis" ikon="ri-edit-2-line">Revisi PO</TombolLink>}
          <TombolCetak />
        </div>} />

      <div className="space-y-5">
        {sp.pesan && PESAN[sp.pesan] && <Info nada="baik">{PESAN[sp.pesan]}</Info>}
        <div className="grid gap-5 xl:grid-cols-3">
        <Kartu judul="Rincian pesanan" className="kartu-cetak xl:col-span-2"><Rincian data={[
          ["Tanggal PO", tanggal(po.tanggal)], ...(harga ? [["Vendor", `${po.vendor} (${po.vendor_kode})`] as [string, string]] : []),
          ["Site tujuan", po.site], ["Gudang tujuan", po.gudang ?? "Ditentukan saat datang"],
          ["Dari PR", po.pr_id ? <Link href={`/pembelian/pr/${po.pr_id}`} className="underline">{po.pr_nomor}</Link> : "—"],
          ["Dari penawaran", po.penawaran_nomor ?? "—"], ["Dibuat oleh", `${po.pembuat} · ${waktu(po.dibuat_pada)}`],
          ...(po.alasan_tutup ? [["Ditutup/dibatalkan", `${po.penutup} · ${waktu(po.ditutup_pada)} — ${po.alasan_tutup}`] as [string, string]] : []),
        ]} /></Kartu>
        <Kartu judul="Ringkasan" className="tanpa-cetak">
          <ul className="-my-2 divide-y divide-gray-100 text-sm">
            {([
              ["Baris barang", (po.baris as R[]).length],
              ["Baris sudah lengkap", (po.baris as R[]).filter((b) => b.posisi && Number(b.posisi.sisaMax) <= 0).length],
              ["Penerimaan", po.penerimaan.length],
              ["Retur", po.retur.length],
              ...(punya(u, "faktur.lihat") ? [["Faktur", po.faktur.length], ["Faktur/nota menunggu keputusan", (po.faktur as R[]).filter((f) => f.status === "DIAJUKAN").length + (po.nota as R[]).filter((n) => n.status === "DIAJUKAN").length]] : []),
              ...(harga && revisiIni ? [["Total PO berlaku", rupiah(revisiIni.total_hitung)]] : []),
            ] as [string, number | string][]).map(([k, v]) => <li key={k} className="flex items-center justify-between gap-3 py-2.5"><span className="text-gray-600">{k}</span><span className="angka font-semibold text-primary">{typeof v === "number" ? angka(v) : v}</span></li>)}
          </ul>
        </Kartu>
        </div>

        {/* Revisi menunggu keputusan */}
        {ajuan && (
          <Kartu judul={ajuan.revisi_no === 0 ? "PO menunggu persetujuan" : `Revisi ${ajuan.revisi_no} menunggu persetujuan`} className="tanpa-cetak ring-2 ring-amber-300">
            <div className="space-y-4">
              {ajuan.revisi_no > 0 && <p className="text-sm"><b>Alasan revisi:</b> {ajuan.alasan}</p>}
              <p className="text-sm text-gray-500">Diajukan oleh {ajuan.pembuat} · {waktu(ajuan.dibuat_pada)}</p>
              <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
                <thead><tr className="border-b text-left text-xs uppercase text-gray-500"><th className="py-2">Barang</th>{ajuan.revisi_no > 0 && <th className="text-right">Sekarang</th>}<th className="text-right">Diajukan</th></tr></thead>
                <tbody className="divide-y divide-gray-100">{(po.baris as R[]).map((b) => {
                  const lama = versi(b, revBerlaku), baru = versi(b, ajuan.revisi_no);
                  const fmt = (v?: R) => (v ? `${angka(v.qty)} ${b.satuan}${harga ? ` × ${rupiah(v.harga_satuan)}` : ""}` : "—");
                  const beda = ajuan.revisi_no > 0 && fmt(lama) !== fmt(baru);
                  return <tr key={b.id} className={cx(beda && "bg-amber-50")}><td className="py-2">{b.deskripsi}</td>{ajuan.revisi_no > 0 && <td className="angka text-right">{fmt(lama)}</td>}<td className="angka text-right font-medium">{fmt(baru)}</td></tr>;
                })}</tbody>
              </table></div>
              {harga && <p className="text-sm">Total hitungan sistem: <b className="angka">{rupiah(ajuan.total_hitung)}</b>{ajuan.total_tertulis !== null && ajuan.total_tertulis !== undefined && Number(ajuan.total_tertulis) !== Number(ajuan.total_hitung) && <span className="ml-2 text-amber-800">(tertulis di dokumen {rupiah(ajuan.total_tertulis)} — berbeda)</span>}</p>}
              {(() => { const c = bolehMemutus(u, "PO", po.site_tujuan_id, [ajuan.dibuat_oleh, po.dibuat_oleh]); return <KotakPutusan aksi={aksiPutusRevisi} id={ajuan.id} boleh={c.ok} alasan={c.alasan} labelSetuju={ajuan.revisi_no === 0 ? "Setujui & terbitkan" : "Setujui revisi"} />; })()}
            </div>
          </Kartu>
        )}

        {/* Posisi barang */}
        <Bagian id="barang" judul={`Barang (versi berlaku: ${po.revisi_berlaku === null ? "belum terbit" : `revisi ${revBerlaku}`})`}>
          <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-3">Barang</th><th className="px-2 text-right">Dipesan</th>
                {harga && <><th className="px-2 text-right">Harga PO</th><th className="px-2 text-right">Subtotal</th></>}
                <th className="px-2 text-right">Datang</th><th className="px-2 text-right">Baik</th><th className="px-2 text-right">Ditolak</th><th className="px-2 text-right">Diretur</th><th className="px-2 text-right">Ditagih</th><th className="pl-2 text-right">Sisa ditunggu</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-100">{(po.baris as R[]).map((b) => {
                const v = versi(b, revBerlaku); const p = b.posisi as R | undefined;
                return (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-3">{b.deskripsi}<span className="block text-xs text-gray-500">{[b.part_number, b.bukan_barang_stok && "bukan barang stok"].filter(Boolean).join(" · ")}</span></td>
                    <td className="angka px-2 text-right">{angka(v?.qty)} {b.satuan}</td>
                    {harga && <><td className="angka px-2 text-right">{rupiah(v?.harga_satuan)}{Number(v?.diskon_rupiah) > 0 && <span className="block text-xs text-gray-500">disc {rupiah(v?.diskon_rupiah)}</span>}</td><td className="angka px-2 text-right">{rupiah(v?.subtotal)}</td></>}
                    <td className="angka px-2 text-right">{angka(p?.datang)}{p?.dikirimVendor !== null && p?.dikirimVendor !== undefined && <span className="block text-xs text-gray-500">SJ {angka(p.dikirimVendor)}</span>}</td>
                    <td className="angka px-2 text-right">{angka(p?.baik)}</td>
                    <td className={cx("angka px-2 text-right", p?.ditolak > 0 && "text-ktu-red")}>{angka(p?.ditolak)}</td>
                    <td className="angka px-2 text-right">{angka(p?.dikembalikan)}</td>
                    <td className="angka px-2 text-right">{angka(p?.ditagih)}</td>
                    <td className="angka pl-2 text-right font-semibold">{p ? (p.sisaMin === p.sisaMax ? angka(p.sisaMax) : `${angka(p.sisaMin)}–${angka(p.sisaMax)}`) : "—"}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          {(po.baris as R[]).some((b) => b.posisi && b.posisi.sisaMin !== b.posisi.sisaMax) && (
            <p className="mt-3 text-xs text-gray-500">Sisa ditampilkan sebagai rentang karena belum diputuskan apakah barang yang ditolak/kurang kirim akan dikirim ulang vendor (Q-ARCH-14). Tutup PO bila sisa tidak ditunggu lagi.</p>
          )}
          {harga && revisiIni && (
            <dl className="mt-4 ml-auto max-w-sm space-y-1 border-t border-gray-100 pt-3 text-sm">
              {[["Diskon dokumen", -Number(revisiIni.diskon_dokumen)], [`PPN (sesuai dokumen)${revisiIni.ppn_keterangan ? ` — ${revisiIni.ppn_keterangan}` : ""}`, revisiIni.ppn_nilai], [`Biaya tambahan${revisiIni.biaya_keterangan ? ` — ${revisiIni.biaya_keterangan}` : ""}`, revisiIni.biaya_tambahan]]
                .filter(([, v]) => Number(v) !== 0).map(([k, v]) => <div key={String(k)} className="flex justify-between gap-4"><dt className="text-gray-500">{k}</dt><dd className="angka">{rupiah(v as number)}</dd></div>)}
              <div className="flex justify-between gap-4 text-base font-semibold"><dt>Total PO</dt><dd className="angka">{rupiah(revisiIni.total_hitung)}</dd></div>
              {revisiIni.total_tertulis !== null && Number(revisiIni.total_tertulis) !== Number(revisiIni.total_hitung) && <div className="flex justify-between gap-4 text-amber-800"><dt>Tertulis di dokumen</dt><dd className="angka">{rupiah(revisiIni.total_tertulis)}</dd></div>}
            </dl>
          )}
        </Bagian>

        {/* Penerimaan */}
        <Bagian id="penerimaan" judul={`Penerimaan barang (${po.penerimaan.length})`}>
          {!po.penerimaan.length ? <p className="text-sm text-gray-500">Belum ada barang yang diterima.</p> : (
            <ul className="space-y-4">{(po.penerimaan as R[]).map((pn) => (
              <li key={pn.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-semibold">{pn.nomor}</p><p className="text-xs text-gray-500">{tanggal(pn.tanggal)} · {pn.gudang} · oleh {pn.penerima}{pn.no_sj_vendor && ` · SJ vendor ${pn.no_sj_vendor}`}</p>
                    <p className="mt-1 text-xs text-gray-500">{pn.masuk_stok ? "Barang baik masuk stok gudang." : "Tidak menambah stok (aturan Q-PO-5 belum diputuskan)."}</p></div>
                  {punya(u, "penerimaan.buat") && (pn.baris as R[]).some((x) => Number(x.qty_baik) > 0) && <TombolLink href={`/pembelian/po/${id}/retur?penerimaan=${pn.id}`} gaya="garis" className="tanpa-cetak">Ajukan retur</TombolLink>}
                </div>
                <ul className="mt-2 divide-y divide-gray-200/70 text-sm">{(pn.baris as R[]).map((x) => {
                  const b = (po.baris as R[]).find((y) => y.id === x.po_baris_id);
                  return <li key={x.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span>{b?.deskripsi} <Tanda t={x.tanda_selisih} /></span>
                    <span className="angka text-gray-700">baik {angka(x.qty_baik)}{Number(x.qty_ditolak) > 0 && <> · <span className="text-ktu-red">ditolak {angka(x.qty_ditolak)}</span> ({x.alasan_tolak})</>}{x.qty_sj_vendor !== null && ` · SJ ${angka(x.qty_sj_vendor)}`}</span></li>;
                })}</ul>
                {pn.catatan && <p className="mt-2 text-xs text-gray-600">Catatan: {pn.catatan}</p>}
              </li>
            ))}</ul>
          )}
        </Bagian>

        {/* Retur */}
        {po.retur.length > 0 && (
          <Bagian id="retur" judul={`Retur ke vendor (${po.retur.length})`}>
            <ul className="space-y-4">{(po.retur as R[]).map((r) => {
              const c = bolehMemutus(u, "RETUR", po.site_tujuan_id, [r.dibuat_oleh]);
              return (
                <li key={r.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold">{r.nomor}</p><p className="text-xs text-gray-500">dari {r.penerimaan_nomor} · {tanggal(r.tanggal)} · oleh {r.pembuat}</p></div><Lencana status={r.status} /></div>
                  <p className="mt-1 text-sm">Alasan: {r.alasan}</p>
                  <ul className="mt-1 text-sm">{(r.baris as R[]).map((x) => <li key={x.id}>{(po.baris as R[]).find((y) => y.id === x.po_baris_id)?.deskripsi}: <span className="angka">{angka(x.qty)}</span></li>)}</ul>
                  {r.status === "DIAJUKAN" && <div className="tanpa-cetak mt-3"><KotakPutusan aksi={aksiPutusRetur} id={r.id} boleh={c.ok} alasan={c.alasan} catatanSetuju="Bila disetujui, barang dikeluarkan dari stok (bila penerimaannya masuk stok)." /></div>}
                  {r.pemutus && <p className="mt-2 text-xs text-gray-500">Diputus {r.pemutus} · {waktu(r.diputus_pada)}{r.catatan_putusan && ` — ${r.catatan_putusan}`}</p>}
                </li>
              );
            })}</ul>
          </Bagian>
        )}

        {/* Faktur & nota */}
        {(punya(u, "faktur.lihat")) && (
          <Bagian id="faktur" judul={`Faktur & nota (${po.faktur.length})`}>
            {!po.faktur.length ? <p className="text-sm text-gray-500">Belum ada faktur dari vendor.</p> : (
              <ul className="space-y-4">{(po.faktur as R[]).map((f) => {
                const c = bolehMemutus(u, "FAKTUR", po.site_tujuan_id, [f.dibuat_oleh]);
                const nota = (po.nota as R[]).filter((n) => n.faktur_id === f.id);
                return (
                  <li key={f.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div><p className="font-semibold">{f.nomor} <span className="font-normal text-gray-500">· No. vendor {f.nomor_faktur_vendor}</span></p><p className="text-xs text-gray-500">{tanggal(f.tanggal_faktur)} · dicatat {f.pembuat}</p></div>
                      <div className="flex flex-wrap items-center gap-2"><Lencana status={f.status} />{f.kemungkinan_ganda && <span className="rounded-full bg-ktu-red-50 px-2 py-0.5 text-xs text-ktu-red-800">Kemungkinan faktur ganda</span>}
                        {f.status === "DISETUJUI" && punya(u, "faktur.buat") && <TombolLink href={`/pembelian/po/${id}/nota?faktur=${f.id}`} gaya="garis" className="tanpa-cetak">Catat nota kredit/debit</TombolLink>}</div>
                    </div>
                    <ul className="mt-2 divide-y divide-gray-200/70 text-sm">{(f.baris as R[]).map((x) => (
                      <li key={x.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span>{(po.baris as R[]).find((y) => y.id === x.po_baris_id)?.deskripsi} <Tanda t={x.tanda_selisih} /></span>
                        <span className="angka">{angka(x.qty)}{harga && <> × {rupiah(x.harga_satuan)} = <b>{rupiah(x.subtotal)}</b>{x.harga_po !== null && Number(x.harga_po) !== Number(x.harga_satuan) && <span className="ml-1 text-xs text-amber-800">(PO {rupiah(x.harga_po)})</span>}</>}</span></li>
                    ))}</ul>
                    {harga && <p className="mt-2 text-right text-sm">Total faktur: <b className="angka">{rupiah(f.total_hitung)}</b>{f.total_tertulis !== null && Number(f.total_tertulis) !== Number(f.total_hitung) && <span className="ml-1 text-amber-800">(tertulis {rupiah(f.total_tertulis)})</span>}</p>}
                    {f.status === "DIAJUKAN" && <div className="tanpa-cetak mt-3"><KotakPutusan aksi={aksiPutusFaktur} id={f.id} boleh={c.ok} alasan={c.alasan} /></div>}
                    {nota.length > 0 && <ul className="mt-3 space-y-2 border-t border-gray-200 pt-3">{nota.map((n) => {
                      const cn = bolehMemutus(u, "NOTA", po.site_tujuan_id, [n.dibuat_oleh]);
                      return <li key={n.id} className="text-sm"><div className="flex flex-wrap justify-between gap-2"><span><b>{n.nomor}</b> · Nota {n.jenis === "KREDIT" ? "kredit (mengurangi)" : "debit (menambah)"}{harga && <> · <span className="angka">{rupiah(n.nilai)}</span></>} · {n.alasan}</span><Lencana status={n.status} /></div>
                        {n.status === "DIAJUKAN" && <div className="tanpa-cetak mt-2"><KotakPutusan aksi={aksiPutusNota} id={n.id} boleh={cn.ok} alasan={cn.alasan} /></div>}</li>;
                    })}</ul>}
                  </li>
                );
              })}</ul>
            )}
          </Bagian>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-2">
        {/* Riwayat revisi */}
        <Bagian id="revisi" judul="Riwayat versi PO">
          <ol className="space-y-2 text-sm">{(po.revisi as R[]).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2 last:border-0">
              <span><b>{r.revisi_no === 0 ? "Versi awal" : `Revisi ${r.revisi_no}`}</b>{r.alasan && ` — ${r.alasan}`}<span className="block text-xs text-gray-500">oleh {r.pembuat} · {waktu(r.dibuat_pada)}{r.pemutus && ` · diputus ${r.pemutus}`}{r.catatan_putusan && ` — ${r.catatan_putusan}`}</span></span>
              <span className="flex items-center gap-2">{harga && <span className="angka text-gray-600">{rupiah(r.total_hitung)}</span>}<Lencana status={r.status} />{r.revisi_no === revBerlaku && po.revisi_berlaku !== null && <span className="text-xs font-semibold text-ktu-red">BERLAKU</span>}</span>
            </li>
          ))}</ol>
        </Bagian>

        {terbit && bolehTutup.ok && (
          <Kartu judul="Tutup atau batalkan PO" className="tanpa-cetak">
            <FormAksi aksi={aksiTutupPO} konfirmasi="Lanjutkan? Tindakan ini tercatat dan tidak bisa dibatalkan.">
              <input type="hidden" name="poId" value={id} />
              <p className="text-sm text-gray-600"><b>Tutup</b>: sisa barang tidak lagi ditunggu (barang yang sudah datang tetap tercatat). <b>Batalkan</b>: hanya bila belum ada barang datang.</p>
              <AreaTeks label="Alasan" name="alasan" wajib rows={2} />
              <div className="flex flex-wrap gap-2"><TombolKirim gaya="garis" name="mode" value="TUTUP">Tutup sisa PO</TombolKirim><TombolKirim gaya="bahaya" name="mode" value="BATALKAN">Batalkan PO</TombolKirim></div>
            </FormAksi>
          </Kartu>
        )}
        </div>
      </div>
    </>
  );
}
