import { muat } from "@/lib/halaman";
import { daftarAkun } from "@/lib/services/akun";
import { waktu } from "@/lib/format";
import { Daftar, JudulHalaman, Kosong, TombolLink } from "@/components/ui";
import { Saring, SaringPilih, SaringTeks } from "@/components/saring";
import { BilahAngka } from "@/components/ringkasan";
import { LABEL_PERAN, StatusAkun } from "./status";

export const metadata = { title: "Akun & Akses" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default async function DaftarAkun({ searchParams }: { searchParams: Promise<{ cari?: string; peran?: string; status?: string }> }) {
  const sp = await searchParams;
  const { d } = await muat("akun.kelola", (k) => daftarAkun(k) as Promise<R[]>);
  const q = sp.cari?.trim().toLowerCase();
  const baris = d.filter((r) =>
    (!q || `${r.login_id} ${r.nama_tampil} ${r.nomor_karyawan ?? ""}`.toLowerCase().includes(q)) &&
    (!sp.peran || r.peran_dasar === sp.peran) &&
    (!sp.status || (sp.status === "AKTIF" ? r.aktif : sp.status === "NONAKTIF" ? !r.aktif : r.terkunci_sampai && new Date(r.terkunci_sampai) > new Date())));
  const kini = new Date();
  const terkunci = d.filter((r) => r.terkunci_sampai && new Date(r.terkunci_sampai) > kini).length;
  const tanpaMfa = d.filter((r) => r.aktif && (r.peran_dasar === "ADMIN" || r.peran_dasar === "MANAJEMEN") && !r.mfa_aktif).length;
  const wajibGanti = d.filter((r) => r.aktif && r.wajib_ganti_password).length;
  return (
    <>
      <JudulHalaman judul="Akun & Akses" sub="Akun aplikasi hanya dibuat oleh Admin. Hak akses Karyawan diberikan per peran dan lokasi."
        aksi={<TombolLink href="/admin/akun/baru" ikon="ri-user-add-line">Buat akun</TombolLink>} />
      <BilahAngka item={[
        { label: "Akun aktif", nilai: d.filter((r) => r.aktif).length, catatan: `${d.filter((r) => !r.aktif).length} nonaktif` },
        { label: "Terkunci sementara", nilai: terkunci, nada: terkunci ? "peringatan" : "netral", catatan: "karena salah password" },
        { label: "Admin/Manajemen tanpa MFA", nilai: tanpaMfa, nada: tanpaMfa ? "peringatan" : "baik", catatan: "MFA wajib untuk peran ini" },
        { label: "Wajib ganti password", nilai: wajibGanti, catatan: "masih memakai password sementara" },
      ]} />
      <Saring>
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="ID login, nama, nomor karyawan" />
        <SaringPilih name="peran" label="Peran" nilai={sp.peran} opsi={Object.entries(LABEL_PERAN).map(([nilai, label]) => ({ nilai, label }))} />
        <SaringPilih name="status" label="Status" nilai={sp.status} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }, { nilai: "TERKUNCI", label: "Terkunci" }]} />
      </Saring>
      <Daftar baris={baris} kunci={(r) => r.id} href={(r) => `/admin/akun/${r.id}`}
        kolom={[
          { judul: "Akun", isi: (r) => <>{r.nama_tampil}<span className="block font-mono text-xs font-normal text-gray-500">{r.login_id}</span></> },
          { judul: "Peran", isi: (r) => LABEL_PERAN[r.peran_dasar] },
          { judul: "Hak akses", isi: (r) => (r.peran_dasar === "ADMIN" ? "Semua modul" : r.peran_fungsional ?? (r.peran_dasar === "MANAJEMEN" ? "Lihat semua (baca saja)" : "—")) },
          { judul: "Terakhir masuk", isi: (r) => waktu(r.terakhir_login), sembunyiHp: true },
          { judul: "Status", isi: (r) => <StatusAkun r={r as never} /> },
        ]} kosong={<Kosong judul="Tidak ada akun yang cocok" ikon="ri-shield-user-line" />} />
    </>
  );
}
