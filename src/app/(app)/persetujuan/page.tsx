import Link from "next/link";
import { muat } from "@/lib/halaman";
import { halamanPersetujuan } from "@/lib/services/beranda";
import { JENIS_PERSETUJUAN } from "@/lib/izin";
import { angka, waktu } from "@/lib/format";
import { JudulHalaman, Kosong, cx } from "@/components/ui";
import { BilahAngka, TabStatus } from "@/components/ringkasan";
import { Saring, SaringTeks } from "@/components/saring";

export const metadata = { title: "Persetujuan" };

const HARI = 24 * 60 * 60 * 1000;
const umur = (w: string | Date) => Math.floor((Date.now() - new Date(w).getTime()) / HARI);

export default async function Persetujuan({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const sp = await searchParams;
  const { d } = await muat(undefined, (k) => halamanPersetujuan(k));
  const bisaSemua = d.filter((a) => a.bolehPutus);
  const jumlahJenis = bisaSemua.reduce<Record<string, number>>((m, a) => ({ ...m, [a.jenis]: (m[a.jenis] ?? 0) + 1 }), {});
  const opsi = Object.keys(jumlahJenis).map((j) => [j, JENIS_PERSETUJUAN[j as keyof typeof JENIS_PERSETUJUAN] ?? j] as [string, string]);
  // Pencarian di antrean yang sudah tersaring izin (bukan kueri baru): nomor, judul, pembuat, alasan.
  const q = (sp.q ?? "").trim().toLowerCase();
  const cocok = (a: (typeof d)[number]) => !q || [a.nomor, a.judul, a.pembuat, a.alasan].some((x) => String(x ?? "").toLowerCase().includes(q));
  const bisa = bisaSemua.filter((a) => (!sp.status || a.jenis === sp.status) && cocok(a));
  const lain = d.filter((a) => !a.bolehPutus && cocok(a));
  const tertua = bisaSemua.length ? Math.max(...bisaSemua.map((a) => umur(a.waktu))) : 0;

  const Item = ({ a, redup }: { a: (typeof d)[number]; redup?: boolean }) => {
    const hari = umur(a.waktu);
    return (
      <li>
        <Link href={a.href} className={cx("group flex items-center gap-4 rounded-2xl bg-white p-4 shadow-md transition-all hover:-translate-y-0.5 hover:shadow-xl sm:px-6", redup && "opacity-80")}>
          <span className={cx("hidden h-10 w-10 shrink-0 items-center justify-center rounded-full sm:flex", redup ? "bg-gray-100 text-gray-500" : "bg-amber-50 text-amber-700")} aria-hidden>
            <i className={redup ? "ri-time-line" : "ri-checkbox-multiple-line"} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{JENIS_PERSETUJUAN[a.jenis]}</p>
            <p className="truncate font-semibold text-primary">{a.judul}</p>
            <p className="text-xs text-gray-500">{a.nomor} · oleh {a.pembuat} · {waktu(a.waktu)}</p>
            {a.alasan && <p className="mt-1 text-xs text-gray-500">{a.alasan}</p>}
          </div>
          <span className={cx("angka shrink-0 text-right text-xs", hari >= 3 && !redup ? "font-semibold text-ktu-red" : "text-gray-500")}>
            {hari === 0 ? "hari ini" : `${angka(hari)} hari`}<span className="block font-normal text-gray-400">menunggu</span>
          </span>
          <i className="ri-arrow-right-s-line text-xl text-gray-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </li>
    );
  };

  return (
    <>
      <JudulHalaman judul="Persetujuan" sub="Dokumen yang menunggu keputusan. Anda tidak bisa memutus dokumen buatan sendiri." />
      <BilahAngka item={[
        { label: "Menunggu keputusan Anda", nilai: bisaSemua.length, nada: bisaSemua.length ? "peringatan" : "baik" },
        { label: "Jenis dokumen", nilai: opsi.length, catatan: "dalam antrean Anda" },
        { label: "Paling lama menunggu", nilai: tertua, catatan: "hari sejak diajukan" },
        { label: "Menunggu orang lain", nilai: lain.length, catatan: "buatan Anda / bukan kewenangan Anda" },
      ]} />
      {d.length > 0 && (
        <Saring aksi="/persetujuan">
          <SaringTeks name="q" label="Cari" nilai={sp.q} placeholder="Nomor, judul, atau nama pembuat" />
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
        </Saring>
      )}
      {opsi.length > 1 && <TabStatus dasar="/persetujuan" aktif={sp.status} opsi={opsi} jumlah={jumlahJenis} lain={{ q: sp.q }} label="Saring jenis dokumen" />}
      <section aria-labelledby="judul-anda">
        <h2 id="judul-anda" className="mb-3 text-lg font-semibold text-primary">Perlu keputusan Anda</h2>
        {!bisa.length
          ? <Kosong judul={q ? "Tidak ada yang cocok dengan pencarian" : sp.status ? "Tidak ada dokumen jenis ini" : "Tidak ada yang menunggu keputusan Anda"} ikon={q ? "ri-search-line" : "ri-checkbox-circle-line"} />
          : <ul className="space-y-2.5">{bisa.map((a) => <Item key={`${a.jenis}-${a.id}`} a={a} />)}</ul>}
      </section>
      {lain.length > 0 && (
        <section aria-labelledby="judul-lain" className="mt-8">
          <h2 id="judul-lain" className="mb-1 text-lg font-semibold text-primary">Menunggu orang lain</h2>
          <p className="mb-3 text-sm text-gray-500">Terlihat oleh Anda, tetapi diputus oleh penyetuju lain.</p>
          <ul className="space-y-2.5">{lain.map((a) => <Item key={`${a.jenis}-${a.id}`} a={a} redup />)}</ul>
        </section>
      )}
    </>
  );
}
