import { muat } from "@/lib/halaman";
import { daftarVendor } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { Paginasi } from "@/components/data-induk";

export const metadata = { title: "Vendor" };
type SP = { cari?: string; status?: string; hal?: string };
export default async function Vendor({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { u, d } = await muat("vendor.lihat", (k) => daftarVendor(k, { cari: sp.cari, status: sp.status ?? "AKTIF", hal: Number(sp.hal) }));
  return (
    <>
      <JudulHalaman judul="Vendor" sub="Data vendor bersifat rahasia (L3) dan hanya terlihat oleh yang berwenang."
        aksi={(punya(u, "po.buat") || punya(u, "master.kelola")) && <TombolLink href="/pembelian/vendor/baru" ikon="ri-add-line">Tambah vendor</TombolLink>} />
      <Saring aksi="/pembelian/vendor">
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nama, kode, kontak, telepon" />
        <SaringPilih name="status" label="Status" nilai={sp.status ?? "AKTIF"} semua="Semua status" opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
      </Saring>
      <Daftar<Record<string, string>> baris={d.baris} kunci={(r) => r.id} href={(r) => `/pembelian/vendor/${r.id}`}
        kolom={[
          { judul: "Vendor", isi: (r) => <>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.kode}</span></> },
          { judul: "Kontak", isi: (r) => [r.kontak, r.telepon].filter(Boolean).join(" · ") || "—" },
          { judul: "PO terbuka", isi: (r) => r.po_terbuka, kanan: true }, { judul: "Semua PO", isi: (r) => r.jumlah_po, kanan: true, sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} /> },
        ]} kosong={<Kosong judul="Tidak ada vendor yang cocok" ikon="ri-store-2-line" />} />
      <Paginasi {...d} dasar="/pembelian/vendor" sp={sp} />
    </>
  );
}
