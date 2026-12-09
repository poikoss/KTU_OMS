import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailBarang, pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { angka, tanggal, waktu } from "@/lib/format";
import { aksiAktifBarang, aksiTambahKodeLama } from "@/app/aksi/master";
import { FormAksi, Isian, TombolKirim } from "@/components/form";
import { DaftarPemakaian, FormStatusAktif, PesanSimpan } from "@/components/data-induk";
import { JudulHalaman, Kartu, Lencana, Rincian, cx, kelasTombol } from "@/components/ui";
import { FormBarang } from "../form-barang";

export const metadata = { title: "Barang" };
export default async function DetailBarang({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ubah?: string; pesan?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { u, d } = await muat("master.lihat", async (k) => ({ b: await detailBarang(k, id), p: await pilihan(k) }));
  if (!d.b) notFound();
  const b = d.b;
  const kelola = punya(u, "master.kelola");
  const p = b.pemakaian;
  // Pilihan satuan/kategori: yang aktif + nilai barang ini sendiri walau sudah nonaktif.
  const satuan = d.p.satuan.some((s) => s.id === b.satuan_id) ? d.p.satuan : [...d.p.satuan, { id: b.satuan_id, kode: b.satuan, nama: `${b.satuan_nama} (nonaktif)` }];
  const kategori = !b.kategori_id || d.p.kategori.some((s) => s.id === b.kategori_id) ? d.p.kategori : [...d.p.kategori, { id: b.kategori_id, nama: `${b.kategori} (nonaktif)` }];
  return (
    <>
      <JudulHalaman judul={b.nama} sub={[b.kode, b.part_number, b.merk].filter(Boolean).join(" · ")} kembali={{ href: "/data-induk/barang", label: "Barang" }}
        status={<Lencana status={b.aktif ? "AKTIF" : "NONAKTIF"} />} />
      <PesanSimpan pesan={sp.pesan} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Kartu judul="Data barang">
            {sp.ubah === "1" && kelola ? <FormBarang b={b} satuan={satuan} kategori={kategori} satuanTerkunci={p.total > 0} /> : (
              <>
                <Rincian data={[["Kode", b.kode], ["Part number", b.part_number], ["Merk", b.merk], ["Kategori", b.kategori], ["Satuan", `${b.satuan} — ${b.satuan_nama}`], ["Posisi rak", b.posisi_rak],
                  ["Batas minimum", angka(b.batas_min)], ["Pesan ulang (ROP)", angka(b.batas_rop)], ["Batas maksimum", angka(b.batas_max)], ["Dibuat", `${tanggal(b.dibuat_pada)}${b.pembuat ? ` oleh ${b.pembuat}` : ""}`]]} />
                {kelola && <Link href={`/data-induk/barang/${id}?ubah=1`} className={cx(kelasTombol("garis"), "mt-5")}><i className="ri-edit-line" aria-hidden />Ubah data</Link>}
              </>
            )}
          </Kartu>
          {b.stok && (
            <Kartu judul="Sisa stok per gudang" aksi={<Link href={`/stok/riwayat?barang=${id}`} className="text-sm font-medium text-gray-500 hover:text-primary">Riwayat →</Link>}>
              {b.stok.length ? (
                <ul className="-my-2 divide-y divide-gray-100">
                  {b.stok.map((s: Record<string, string>) => (
                    <li key={s.gudang} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="text-gray-700">{s.gudang}<span className="block text-xs text-gray-500">terakhir bergerak {tanggal(s.terakhir)}</span></span>
                      <span className={cx("angka font-semibold", Number(s.saldo) < 0 && "text-ktu-red")}>{angka(s.saldo)} {b.satuan}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">Belum ada pergerakan stok di gudang yang bisa Anda lihat. Stok awal yang belum dicatat tidak dianggap nol.</p>}
            </Kartu>
          )}
          <Kartu judul="Kode lama (workbook)">
            {b.kodeLama.length ? (
              <ul className="-my-2 divide-y divide-gray-100">
                {b.kodeLama.map((x: Record<string, string>) => <li key={x.id} className="py-2.5 text-sm"><span className="font-mono font-medium">{x.kode_lama}</span><span className="text-gray-500"> · {x.sumber}{x.catatan ? ` · ${x.catatan}` : ""}</span></li>)}
              </ul>
            ) : <p className="text-sm text-gray-500">Belum ada kode lama yang dipetakan.</p>}
            {kelola && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-primary">Petakan kode lama</summary>
                <FormAksi aksi={aksiTambahKodeLama} className="mt-3" kosongkanSetelahBerhasil>
                  <input type="hidden" name="id" value={id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Isian label="Kode lama" name="kodeLama" wajib maxLength={60} />
                    <Isian label="Sumber" name="sumber" wajib maxLength={80} placeholder="mis. nama sheet workbook" />
                  </div>
                  <Isian label="Catatan" name="catatan" maxLength={500} />
                  <TombolKirim gaya="garis">Simpan pemetaan</TombolKirim>
                </FormAksi>
              </details>
            )}
          </Kartu>
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Dipakai di transaksi">
            <DaftarPemakaian data={[["Catatan stok (ledger)", p.mutasi], ["Baris permintaan barang", p.pr], ["Baris penawaran", p.penawaran], ["Baris PO", p.po], ["Baris surat jalan", p.sj]]} />
            <p className="mt-4 text-xs text-gray-500">Barang tidak pernah dihapus agar riwayat transaksi tetap utuh.</p>
          </Kartu>
          {kelola && (
            <Kartu judul={b.aktif ? "Nonaktifkan barang" : "Aktifkan barang"}>
              <FormStatusAktif id={id} aktif={b.aktif} aksi={aksiAktifBarang} label="barang" />
            </Kartu>
          )}
          {b.riwayat && (
            <Kartu judul="Riwayat perubahan">
              {b.riwayat.length ? (
                <ol className="-my-2 divide-y divide-gray-100">
                  {b.riwayat.map((a: Record<string, string>) => <li key={a.id} className="py-2.5"><p className="font-mono text-xs">{a.aksi}</p><p className="text-xs text-gray-500">{waktu(a.waktu)} · {a.login_id}{a.alasan ? ` · ${a.alasan}` : ""}</p></li>)}
                </ol>
              ) : <p className="text-sm text-gray-500">Belum ada perubahan tercatat.</p>}
            </Kartu>
          )}
        </div>
      </div>
    </>
  );
}
