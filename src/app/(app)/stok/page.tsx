import Link from "next/link";
import { muat } from "@/lib/halaman";
import { daftarSaldo } from "@/lib/services/stok";
import { gudangUntuk } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { angka, tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, TombolLink, Tertunda, cx, kelasTombol } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";

export const metadata = { title: "Sisa Stok" };

export default async function SisaStok({ searchParams }: { searchParams: Promise<{ gudang?: string; cari?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("stok.lihat", async (k) => ({ saldo: await daftarSaldo(k, { gudangId: sp.gudang, cari: sp.cari }), gudang: await gudangUntuk(k, "stok.lihat") }));
  return (
    <>
      <JudulHalaman judul="Sisa Stok" sub="Dihitung dari seluruh catatan barang masuk dan keluar. Angka ini tidak bisa diubah langsung."
        aksi={<>
          {punya(u, "stok.masuk.buat") && <TombolLink href="/stok/masuk" gaya="garis" ikon="ri-inbox-archive-line">Barang masuk</TombolLink>}
          {punya(u, "stok.keluar.buat") && <TombolLink href="/stok/keluar" gaya="garis" ikon="ri-inbox-unarchive-line">Barang keluar</TombolLink>}
          {/* Unduhan berkas: <a download> biasa, BUKAN <Link> — Link di-prefetch otomatis di build produksi. */}
          <a href={`/api/ekspor/stok${sp.gudang ? `?gudang=${sp.gudang}` : ""}`} className={kelasTombol("halus")} download>
            <i className="ri-download-2-line" aria-hidden /> CSV
          </a>
        </>} />
      <Saring>
        <SaringTeks name="cari" label="Cari barang" nilai={sp.cari} placeholder="Nama, kode, part number" />
        {d.gudang.length > 1 && <SaringPilih name="gudang" label="Gudang" nilai={sp.gudang} opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} semua="Semua gudang" />}
      </Saring>
      <Daftar baris={d.saldo} kunci={(r) => `${r.barang_id}-${r.gudang_id}`} href={(r) => `/stok/riwayat?barang=${r.barang_id}&gudang=${r.gudang_id}`}
        kolom={[
          { judul: "Barang", isi: (r) => <span>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.kode}{r.part_number ? ` · ${r.part_number}` : ""}</span></span> },
          { judul: "Gudang", isi: (r) => r.gudang },
          { judul: "Sisa", kanan: true, isi: (r) => <span className={cx("font-semibold", Number(r.saldo) <= 0 && "text-ktu-red")}>{angka(r.saldo)} <span className="font-normal text-gray-500">{r.satuan}</span></span> },
          { judul: "Min / ROP / Max", kanan: true, isi: (r) => `${angka(r.batas_min)} / ${angka(r.batas_rop)} / ${angka(r.batas_max)}` },
          { judul: "Gerak terakhir", isi: (r) => tanggal(r.terakhir), sembunyiHp: true },
        ]}
        kosong={<Tertunda>Belum ada stok tercatat {sp.cari ? "untuk pencarian ini" : "di gudang Anda"}.</Tertunda>} />
      <p className="mt-4 text-xs text-gray-500">Label status stok (menipis, waktunya pesan, dll.) menunggu keputusan KTU (Q-INV-4). <Link href="/stok/riwayat" className="underline">Lihat riwayat lengkap</Link>.</p>
    </>
  );
}
