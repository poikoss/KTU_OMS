import { muat } from "@/lib/halaman";
import { nomorHal, PER_DAFTAR, totalDari, urlHalPertama } from "@/lib/paginasi";
import { redirect } from "next/navigation";
import { Paginasi } from "@/components/data-induk";
import { daftarKoreksi, ringkasKoreksi } from "@/lib/services/stok";
import { punya } from "@/lib/izin";
import { tanggal } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringTeks } from "@/components/saring";
import { TabStatus } from "@/components/ringkasan";

const STATUS_KOREKSI: [string, string][] = [["DIAJUKAN", "Menunggu persetujuan"], ["DISETUJUI", "Disetujui"], ["DITOLAK", "Ditolak"], ["DIBATALKAN", "Dibatalkan"]];

export const metadata = { title: "Koreksi Stok" };
export default async function Koreksi({ searchParams }: { searchParams: Promise<{ status?: string; cari?: string; hal?: string }> }) {
  const sp = await searchParams;
  const { u, d: { d, jumlah } } = await muat("stok.lihat", async (k) => ({ d: await daftarKoreksi(k, { ...sp, halaman: nomorHal(sp.hal) }), jumlah: await ringkasKoreksi(k) }));
  if (nomorHal(sp.hal) > 1 && !d.length) redirect(urlHalPertama("/stok/koreksi", sp));
  return (
    <>
      <JudulHalaman judul="Koreksi Stok" sub="Penyesuaian hasil hitung fisik dan pembalikan salah catat. Stok baru berubah setelah disetujui orang lain."
        aksi={punya(u, "koreksi.buat") && <TombolLink href="/stok/koreksi/baru" ikon="ri-add-line">Ajukan penyesuaian</TombolLink>} />
      <TabStatus dasar="/stok/koreksi" aktif={sp.status} opsi={STATUS_KOREKSI} jumlah={jumlah} lain={{ cari: sp.cari }} />
      <Saring>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nomor, alasan, atau gudang" />
      </Saring>
      <Daftar baris={d} kunci={(r) => r.id} href={(r) => `/stok/koreksi/${r.id}`}
        kolom={[
          { judul: "Nomor", isi: (r) => r.nomor },
          { judul: "Jenis", isi: (r) => (r.tipe === "PEMBALIKAN" ? "Pembalikan" : "Penyesuaian") },
          { judul: "Gudang", isi: (r) => r.gudang },
          { judul: "Tanggal", isi: (r) => tanggal(r.tanggal) },
          { judul: "Diajukan oleh", isi: (r) => r.pembuat, sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.status} /> },
        ]}
        kosong={<Kosong judul={sp.cari || sp.status ? "Tidak ada koreksi yang cocok" : "Belum ada koreksi stok"} teks={sp.cari || sp.status ? "Ubah kata cari atau pilih status lain." : undefined} ikon="ri-scales-3-line" />} />
      <Paginasi total={totalDari(d)} hal={nomorHal(sp.hal)} perHalaman={PER_DAFTAR} dasar="/stok/koreksi" sp={sp} />
    </>
  );
}
