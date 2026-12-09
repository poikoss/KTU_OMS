import { muat } from "@/lib/halaman";
import { nomorHal, PER_DAFTAR, totalDari, urlHalPertama } from "@/lib/paginasi";
import { redirect } from "next/navigation";
import { Paginasi } from "@/components/data-induk";
import { daftarKaryawan, ringkasKaryawan } from "@/lib/services/karyawan";
import { pilihan } from "@/lib/services/master";
import { punya } from "@/lib/izin";
import { Daftar, JudulHalaman, Kosong, Lencana, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { BilahAngka } from "@/components/ringkasan";

export const metadata = { title: "Karyawan" };
export default async function Karyawan({ searchParams }: { searchParams: Promise<{ cari?: string; site?: string; status?: string; hal?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("karyawan.lihat", async (k) => ({ kr: await daftarKaryawan(k, { cari: sp.cari, siteId: sp.site, status: sp.status, halaman: nomorHal(sp.hal) }), p: await pilihan(k), r: await ringkasKaryawan(k) }));
  if (nomorHal(sp.hal) > 1 && !d.kr.length) redirect(urlHalPertama("/karyawan", sp));
  return (
    <>
      <JudulHalaman judul="Karyawan" sub="Data dasar karyawan. Data pribadi (NIK, rekening, BPJS) hanya untuk yang berwenang."
        aksi={punya(u, "karyawan.kelola") && <TombolLink href="/karyawan/baru" ikon="ri-user-add-line">Tambah karyawan</TombolLink>} />
      <BilahAngka item={[
        { label: "Karyawan aktif", nilai: d.r.aktif },
        { label: "Nonaktif", nilai: d.r.nonaktif },
        { label: "Aktif dengan akun aplikasi", nilai: d.r.berakun },
        { label: "Aktif, belum ditempatkan", nilai: d.r.tanpaSite, nada: d.r.tanpaSite ? "peringatan" : "netral", catatan: "belum punya site" },
      ]} />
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
        ]} kosong={<Kosong judul={sp.cari || sp.site || sp.status ? "Tidak ada karyawan yang cocok" : "Belum ada karyawan"} teks={sp.cari || sp.site || sp.status ? "Ubah kata cari atau saringan." : undefined} ikon="ri-team-line" />} />
      <Paginasi total={totalDari(d.kr)} hal={nomorHal(sp.hal)} perHalaman={PER_DAFTAR} dasar="/karyawan" sp={sp} />
    </>
  );
}
