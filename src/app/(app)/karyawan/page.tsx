import { muat } from "@/lib/halaman";
import { daftarKaryawan } from "@/lib/services/karyawan";
import { pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";

export const metadata = { title: "Karyawan" };
export default async function Karyawan({ searchParams }: { searchParams: Promise<{ cari?: string; site?: string; status?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("karyawan.lihat", async (k) => ({ kr: await daftarKaryawan(k, { cari: sp.cari, siteId: sp.site, status: sp.status }), p: await pilihan(k) }));
  return (
    <>
      <JudulHalaman judul="Karyawan" sub="Data dasar karyawan. Data pribadi (NIK, rekening, BPJS) hanya untuk yang berwenang."
        aksi={punya(u, "karyawan.kelola") && <TombolLink href="/karyawan/baru" ikon="ri-user-add-line">Tambah karyawan</TombolLink>} />
      <Saring>
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Nama, nomor, jabatan" />
        <SaringPilih name="site" label="Site" nilai={sp.site} opsi={d.p.site.map((s) => ({ nilai: s.id, label: s.nama }))} />
        <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} />
      </Saring>
      <Daftar<Record<string, string>> baris={d.kr} kunci={(r) => r.id} href={(r) => `/karyawan/${r.id}`}
        kolom={[
          { judul: "Nama", isi: (r) => <>{r.nama}<span className="block text-xs font-normal text-gray-500">{r.nomor_karyawan ?? "tanpa nomor"}</span></> },
          { judul: "Jabatan", isi: (r) => r.jabatan ?? "—" }, { judul: "Site", isi: (r) => r.site ?? "—" },
          { judul: "Akun", isi: (r) => r.login_id ?? "—", sembunyiHp: true },
          { judul: "Status", isi: (r) => <Lencana status={r.status_aktif} /> },
        ]} kosong={<Kosong judul="Tidak ada karyawan" ikon="ri-team-line" />} />
    </>
  );
}
