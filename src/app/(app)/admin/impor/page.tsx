import Link from "next/link";
import { muat } from "@/lib/halaman";
import { angka, waktu } from "@/lib/format";
import { DAFTAR_JENIS, JENIS_IMPOR } from "@/lib/impor/jenis";
import { STATUS_BATCH, daftarBatch, PER_HALAMAN_IMPOR } from "@/lib/services/impor";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink, kelasTombol } from "@/components/ui";
import { Saring, SaringPilih } from "@/components/saring";

export const metadata = { title: "Impor Data" };
type SP = { status?: string; jenis?: string; hal?: string };
type Batch = { id: string; nomor: string; jenis: keyof typeof JENIS_IMPOR; nama_file: string; format: string; ukuran: number; status: string;
  jumlah_baris: number; jumlah_valid: number; jumlah_karantina: number; jumlah_berhasil: number; jumlah_gagal: number; diunggah_pada: string; pengunggah: string };

const tautan = (sp: SP, hal: number) => {
  const q = new URLSearchParams(Object.entries({ ...sp, hal: hal > 1 ? String(hal) : "" }).filter(([, v]) => v) as [string, string][]).toString();
  return q ? `/admin/impor?${q}` : "/admin/impor";
};

export default async function DaftarImpor({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { d } = await muat("impor", (k) => daftarBatch(k, { status: sp.status, jenis: sp.jenis, hal: Number(sp.hal) || 1 }));
  return (
    <>
      <JudulHalaman judul="Impor Data" sub="Unggah data induk dari Excel/CSV. Berkas diperiksa di area tunggu (staging); baris bermasalah dikarantina, dan tidak ada yang tersimpan sebelum Anda mengonfirmasi."
        aksi={<TombolLink href="/admin/impor/baru" ikon="ri-upload-2-line">Unggah berkas</TombolLink>} />
      <Saring aksi="/admin/impor">
        <SaringPilih name="jenis" label="Jenis data" nilai={sp.jenis} semua="Semua jenis" opsi={DAFTAR_JENIS.map((j) => ({ nilai: j, label: JENIS_IMPOR[j].label }))} />
        <SaringPilih name="status" label="Status" nilai={sp.status} semua="Semua status" opsi={Object.entries(STATUS_BATCH).map(([nilai, label]) => ({ nilai, label }))} />
      </Saring>
      <Daftar<Batch> baris={d.baris as Batch[]} kunci={(b) => b.id} href={(b) => `/admin/impor/${b.id}`}
        kolom={[
          { judul: "Batch", isi: (b) => <><span className="font-medium text-primary">{b.nomor}</span><span className="block text-xs text-gray-500">{JENIS_IMPOR[b.jenis]?.label ?? b.jenis}</span></> },
          { judul: "Berkas", lebar: "min-w-48", isi: (b) => <><span className="break-all">{b.nama_file}</span><span className="block text-xs text-gray-500">{b.format} · {angka(Math.ceil(b.ukuran / 1024))} KB</span></> },
          { judul: "Status", isi: (b) => <Lencana status={b.status} label={STATUS_BATCH[b.status as keyof typeof STATUS_BATCH]} /> },
          { judul: "Baris", isi: (b) => <span className="text-sm">{angka(b.jumlah_baris)} · <span className="text-sky-800">{angka(b.jumlah_valid)} valid</span> · <span className="text-amber-800">{angka(b.jumlah_karantina)} karantina</span>
            {b.status === "DIIMPOR" && <span className="block text-xs text-emerald-800">{angka(b.jumlah_berhasil)} berhasil diimpor</span>}
            {b.status === "GAGAL" && <span className="block text-xs text-ktu-red-800">{angka(b.jumlah_gagal)} gagal, tidak ada yang disimpan</span>}</span> },
          { judul: "Diunggah", sembunyiHp: true, isi: (b) => <>{b.pengunggah}<span className="block text-xs text-gray-500">{waktu(b.diunggah_pada)}</span></> },
        ]}
        kosong={<Kosong judul={sp.status || sp.jenis ? "Tidak ada batch yang cocok" : "Belum ada impor"} teks="Unduh templat di halaman unggah, isi, lalu unggah berkasnya." ikon="ri-file-upload-line" />} />
      {(d.hal > 1 || d.adaBerikutnya) && (
        <nav aria-label="Halaman" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
          <span>Halaman {d.hal} · {PER_HALAMAN_IMPOR} batch per halaman</span>
          <div className="flex gap-2">
            {d.hal > 1 && <Link href={tautan(sp, d.hal - 1)} className={kelasTombol("garis")} rel="prev"><i className="ri-arrow-left-s-line" aria-hidden />Lebih baru</Link>}
            {d.adaBerikutnya && <Link href={tautan(sp, d.hal + 1)} className={kelasTombol("garis")} rel="next">Lebih lama<i className="ri-arrow-right-s-line" aria-hidden /></Link>}
          </div>
        </nav>
      )}
    </>
  );
}
