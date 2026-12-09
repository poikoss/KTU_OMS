import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { punya } from "@/lib/izin";
import { Salah } from "@/lib/galat";
import { angka, tanggal, waktu } from "@/lib/format";
import { gudangUntuk, pilihan } from "@/lib/services/master";
import { BATAS_LAYAR, JENIS_LAPORAN, periode, susunLaporan, type HasilLaporan, type JenisLaporan } from "@/lib/services/laporan";
import { Daftar, Info, JudulHalaman, Kosong, Lencana, cx, kelasTombol } from "@/components/ui";
import { Saring, SaringPilih, SaringTanggal } from "@/components/saring";

type SP = Record<string, string | undefined>;
const STATUS: Partial<Record<JenisLaporan, { nilai: string; label: string }[]>> = {
  "surat-jalan": [{ nilai: "DRAF", label: "Draf" }, { nilai: "DIKIRIM", label: "Dalam perjalanan" }, { nilai: "DITERIMA", label: "Diterima" }, { nilai: "DIBATALKAN", label: "Dibatalkan" }],
  pembelian: [{ nilai: "DIAJUKAN", label: "Menunggu terbit" }, { nilai: "TERBIT", label: "Terbit" }, { nilai: "DITUTUP", label: "Ditutup" }, { nilai: "DITOLAK", label: "Ditolak" }, { nilai: "DIBATALKAN", label: "Dibatalkan" }],
};

export async function generateMetadata({ params }: { params: Promise<{ jenis: string }> }) {
  const { jenis } = await params;
  return { title: JENIS_LAPORAN[jenis as JenisLaporan]?.judul ?? "Laporan" };
}

function format(v: unknown, jenis?: string, kunci?: string) {
  if (v === null || v === undefined || v === "") return <span className="text-gray-400">—</span>;
  if (kunci === "status") return <Lencana status={String(v)} />;
  if (jenis === "angka") return angka(v as string);
  if (jenis === "tanggal") return tanggal(v as string);
  if (jenis === "waktu") return waktu(v as string);
  return String(v);
}

export default async function HalamanLaporan({ params, searchParams }: { params: Promise<{ jenis: string }>; searchParams: Promise<SP> }) {
  const { jenis } = await params;
  if (!(jenis in JENIS_LAPORAN)) notFound();
  const j = jenis as JenisLaporan;
  const sp = await searchParams;
  const { u, d } = await muat("laporan.lihat", async (k) => {
    let h: HasilLaporan | null = null, galat: string | null = null;
    // Izin ditolak (AksesDitolak) diteruskan ke muat(): dicatat di audit lalu diarahkan ke /tidak-diizinkan.
    try { h = await susunLaporan(k, j, sp, "layar"); } catch (e) { if (e instanceof Salah) galat = e.message; else throw e; }
    const gudang = j === "mutasi-stok" || j === "posisi-stok" ? await gudangUntuk(k, "stok.lihat") : [];
    const site = j === "surat-jalan" || j === "pembelian" ? (await pilihan(k)).site : [];
    return { h, galat, gudang, site };
  });
  const { h, galat } = d;
  let p: { dari: string; sampai: string } | null = null;
  try { p = j === "posisi-stok" ? null : periode(sp); } catch { p = null; }
  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <JudulHalaman judul={JENIS_LAPORAN[j].judul} sub={JENIS_LAPORAN[j].ket} kembali={{ href: "/laporan", label: "Laporan" }}
        aksi={punya(u, "ekspor") && h && h.baris.length > 0 && (
          // <a> biasa (bukan Link) agar tidak di-prefetch: setiap ekspor tercatat di audit.
          <a href={`/api/ekspor/${j}${q ? `?${q}` : ""}`} className={kelasTombol("garis")} download><i className="ri-download-2-line" aria-hidden />Ekspor CSV</a>
        )} />
      <Saring aksi={`/laporan/${j}`}>
        {j !== "posisi-stok" && <>
          <SaringTanggal name="dari" label="Dari tanggal" nilai={sp.dari ?? p?.dari} />
          <SaringTanggal name="sampai" label="Sampai tanggal" nilai={sp.sampai ?? p?.sampai} />
        </>}
        {d.gudang.length > 0 && <SaringPilih name="gudang" label="Gudang" nilai={sp.gudang} semua="Semua gudang" opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} />}
        {j === "posisi-stok" && <SaringPilih name="status" label="Tampilkan" nilai={sp.status} semua="Hanya yang bersaldo" opsi={[{ nilai: "SEMUA", label: "Termasuk saldo 0" }]} />}
        {d.site.length > 0 && <SaringPilih name="site" label="Site tujuan" nilai={sp.site} semua="Semua site" opsi={d.site.map((s: { id: string; nama: string }) => ({ nilai: s.id, label: s.nama }))} />}
        {STATUS[j] && <SaringPilih name="status" label="Status" nilai={sp.status} semua="Semua status" opsi={STATUS[j]!} />}
      </Saring>
      {galat && <div className="mb-5"><Info nada="bahaya">{galat}</Info></div>}
      {h && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
            <span>{h.periode ? `Periode ${tanggal(h.periode.dari)} – ${tanggal(h.periode.sampai)} · ` : ""}{angka(h.baris.length)} baris</span>
          </div>
          {h.terpotong && <div className="mb-4"><Info nada="bahaya">Hanya {angka(BATAS_LAYAR)} baris pertama yang ditampilkan. Persempit periode atau saringan{punya(u, "ekspor") ? ", atau ekspor ke CSV" : ""}.</Info></div>}
          <Daftar<Record<string, unknown>> baris={h.baris} kunci={(r) => JSON.stringify([r[h.kolom[0].kunci], r[h.kolom[1].kunci], r[h.kolom[2].kunci], r[h.kolom[3]?.kunci ?? ""]])}
            // Satu baris per sel hanya di tabel (≥ md); di kartu ponsel nilai boleh terbungkus agar tidak melebar keluar layar.
            padat kolom={h.kolom.map((k) => {
              const panjang = ["barang", "vendor", "dokumen", "keterangan", "catatan", "alasan"].includes(k.kunci);
              return { judul: k.judul, kanan: k.jenis === "angka", lebar: panjang ? "min-w-48" : "whitespace-nowrap",
                isi: (r: Record<string, unknown>) => (panjang ? format(r[k.kunci], k.jenis, k.kunci) : <span className="md:whitespace-nowrap">{format(r[k.kunci], k.jenis, k.kunci)}</span>) };
            })}
            kosong={<Kosong judul="Tidak ada data untuk saringan ini" teks="Ubah periode atau saringan." ikon="ri-bar-chart-box-line" />} />
          {h.keterangan.length > 0 && (
            <ul className={cx("mt-5 space-y-1 text-sm text-gray-500")}>{h.keterangan.map((t) => <li key={t} className="flex gap-2"><i className="ri-information-line mt-0.5" aria-hidden />{t}</li>)}</ul>
          )}
        </>
      )}
    </>
  );
}
