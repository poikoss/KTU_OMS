import Link from "next/link";
import { muat } from "@/lib/halaman";
import { halamanPersetujuan } from "@/lib/services/beranda";
import { JENIS_PERSETUJUAN } from "@/lib/izin";
import { waktu } from "@/lib/format";
import { JudulHalaman, Kosong, Lencana } from "@/components/ui";

export const metadata = { title: "Persetujuan" };
export default async function Persetujuan() {
  const { d } = await muat(undefined, (k) => halamanPersetujuan(k));
  const bisa = d.filter((a) => a.bolehPutus), lain = d.filter((a) => !a.bolehPutus);
  const Item = ({ a }: { a: (typeof d)[number] }) => (
    <li><Link href={a.href} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-md transition-all hover:-translate-y-0.5 hover:shadow-xl">
      <div className="min-w-0"><p className="text-xs font-medium uppercase tracking-wide text-gray-400">{JENIS_PERSETUJUAN[a.jenis]}</p><p className="truncate font-semibold">{a.judul}</p><p className="text-xs text-gray-500">{a.nomor} · {a.pembuat} · {waktu(a.waktu)}</p>{a.alasan && <p className="mt-1 text-xs text-gray-500">{a.alasan}</p>}</div>
      <i className="ri-arrow-right-s-line text-xl text-gray-400" aria-hidden /></Link></li>
  );
  return (
    <>
      <JudulHalaman judul="Persetujuan" sub="Dokumen yang menunggu keputusan. Anda tidak bisa memutus dokumen buatan sendiri." />
      {!bisa.length ? <Kosong judul="Tidak ada yang menunggu keputusan Anda" ikon="ri-checkbox-circle-line" /> : <ul className="space-y-2.5">{bisa.map((a) => <Item key={`${a.jenis}-${a.id}`} a={a} />)}</ul>}
      {lain.length > 0 && <><h2 className="mb-2 mt-8 flex items-center gap-2 text-sm font-semibold text-gray-600">Menunggu orang lain <Lencana status="DIAJUKAN" label={String(lain.length)} /></h2><ul className="space-y-2.5 opacity-80">{lain.map((a) => <Item key={`${a.jenis}-${a.id}`} a={a} />)}</ul></>}
    </>
  );
}
