import { muat } from "@/lib/halaman";
import { riwayatMutasi } from "@/lib/services/stok";
import { gudangUntuk, pilihanBarang } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { angka, tanggal, waktu } from "@/lib/format";
import { Daftar, Info, JudulHalaman, Lencana, cx, kelasTombol } from "@/components/ui";
import { Saring, SaringPilih, SaringTanggal } from "@/components/saring";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { aksiAjukanPembalikan } from "@/app/aksi/stok";

export const metadata = { title: "Riwayat Stok" };
const SUMBER: Record<string, string> = { MANUAL: "Catat manual", PENERIMAAN_PO: "Penerimaan PO", RETUR: "Retur ke vendor", SURAT_JALAN: "Surat jalan", KOREKSI: "Koreksi disetujui" };

export default async function Riwayat({ searchParams }: { searchParams: Promise<{ gudang?: string; barang?: string; dari?: string; sampai?: string; nomor?: string; baru?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("stok.lihat", async (k) => ({
    m: await riwayatMutasi(k, { gudangId: sp.gudang, barangId: sp.barang, dari: sp.dari, sampai: sp.sampai }),
    gudang: await gudangUntuk(k, "stok.lihat"), barang: await pilihanBarang(k),
  }));
  const bolehBalik = punya(u, "koreksi.buat");
  return (
    <>
      <JudulHalaman judul="Riwayat Stok" sub="Setiap pergerakan tercatat permanen. Salah catat diperbaiki dengan pembalikan yang disetujui, bukan dihapus."
        aksi={punya(u, "ekspor") && (
          // <a> biasa (bukan Link) agar tidak di-prefetch: setiap ekspor tercatat di audit.
          <a href={`/api/ekspor/mutasi?${new URLSearchParams(Object.entries({ gudang: sp.gudang ?? "", barang: sp.barang ?? "", dari: sp.dari ?? "", sampai: sp.sampai ?? "" }).filter(([, v]) => v))}`} className={kelasTombol("halus")} download><i className="ri-download-2-line" aria-hidden />CSV</a>
        )} />
      {sp.baru && sp.nomor && <div className="mb-4"><Info nada="baik">Tersimpan dengan nomor <b>{sp.nomor}</b>. Sisa stok sudah diperbarui.</Info></div>}
      <Saring>
        <SaringPilih name="barang" label="Barang" nilai={sp.barang} opsi={d.barang.map((b) => ({ nilai: b.id, label: `${b.nama} (${b.kode})` }))} semua="Semua barang" />
        {d.gudang.length > 1 && <SaringPilih name="gudang" label="Gudang" nilai={sp.gudang} opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} semua="Semua gudang" />}
        <SaringTanggal name="dari" label="Dari" nilai={sp.dari} />
        <SaringTanggal name="sampai" label="Sampai" nilai={sp.sampai} />
      </Saring>
      <Daftar baris={d.m} kunci={(r) => r.id}
        kolom={[
          { judul: "Barang", isi: (r) => <span className={cx(sp.nomor && String(r.nomor).startsWith(sp.nomor) && "rounded bg-amber-100 px-1")}>{r.barang_nama}<span className="block text-xs text-gray-500">{r.nomor}</span></span> },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Jenis", isi: (r) => <span className="inline-flex flex-col gap-0.5"><Lencana status={r.jenis} /><span className="text-xs text-gray-500">{SUMBER[r.sumber]}</span></span> },
          { judul: "Jumlah", kanan: true, isi: (r) => <span className={cx("font-semibold", Number(r.qty) > 0 ? "text-emerald-700" : "text-orange-700")}>{Number(r.qty) > 0 ? "+" : ""}{angka(r.qty)} {r.satuan}</span> },
          { judul: "Gudang", isi: (r) => r.gudang, sembunyiHp: true },
          { judul: "Keterangan", sembunyiHp: true, isi: (r) => (
            <div className="max-w-xs space-y-1 text-xs text-gray-600">
              {r.pihak && <p>Pihak: {r.pihak}</p>}{r.no_dokumen && <p>Dok: {r.no_dokumen}</p>}{r.keterangan && <p>{r.keterangan}</p>}
              <p className="text-gray-400">oleh {r.oleh} · {waktu(r.dibuat_pada)}</p>
              {r.dibalik_oleh_nomor && <p className="font-medium text-gray-700">Dibalik oleh {r.dibalik_oleh_nomor}</p>}
              {r.membalik_nomor && <p className="font-medium text-gray-700">Membalik {r.membalik_nomor}</p>}
              {bolehBalik && r.sumber === "MANUAL" && !r.dibalik_oleh_nomor && (
                <details><summary className="cursor-pointer text-ktu-red">Salah catat? Ajukan pembalikan</summary>
                  <FormAksi aksi={aksiAjukanPembalikan} className="mt-2" konfirmasi="Ajukan pembalikan? Perlu persetujuan orang lain sebelum stok berubah.">
                    <input type="hidden" name="mutasiId" value={r.id} />
                    <AreaTeks label="Alasan" name="alasan" wajib rows={2} />
                    <TombolKirim gaya="garis">Ajukan pembalikan</TombolKirim>
                  </FormAksi></details>
              )}
            </div>) },
        ]} />
    </>
  );
}
