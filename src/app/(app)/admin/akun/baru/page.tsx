import { muat } from "@/lib/halaman";
import { daftarKaryawan } from "@/lib/services/karyawan";
import { aksiBuatAkun } from "@/app/aksi/akun";
import { FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BilahAksi, Info, JudulHalaman, Kartu, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Buat Akun" };
export default async function BuatAkun() {
  const { d } = await muat("akun.kelola", (k) => daftarKaryawan(k, { status: "AKTIF" }));
  const tanpaAkun = d.filter((x) => !x.login_id);
  return (
    <>
      <JudulHalaman judul="Buat Akun" kembali={{ href: "/admin/akun", label: "Akun & Akses" }}
        sub="Sistem membuat password sementara. Pemilik akun wajib menggantinya saat pertama masuk." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Kartu className="lg:col-span-2">
          <FormAksi jagaPerubahan aksi={aksiBuatAkun} kosongkanSetelahBerhasil>
            <div className="grid gap-4 sm:grid-cols-2">
              <Isian label="ID login" name="loginId" wajib autoCapitalize="none" autoCorrect="off" spellCheck={false} pattern="[a-zA-Z0-9._\-]{3,40}"
                placeholder="mis. budi.gudang" petunjuk="Huruf kecil, angka, titik, minus. 3–40 karakter. Tidak bisa diubah nanti." />
              <Isian label="Nama tampil" name="namaTampil" wajib placeholder="Nama yang muncul di aplikasi" />
              <Pilihan label="Peran dasar" name="peranDasar" wajib kosong={null} defaultValue="KARYAWAN"
                opsi={[{ nilai: "KARYAWAN", label: "Karyawan — hanya modul yang ditugaskan" }, { nilai: "MANAJEMEN", label: "Manajemen — lihat semua, setujui bila ditugaskan" }, { nilai: "ADMIN", label: "Admin — akses penuh" }]} />
              <Pilihan label="Data karyawan" name="karyawanId" kosong="— Tidak dihubungkan —" opsi={tanpaAkun.map((x) => ({ nilai: x.id, label: `${x.nama}${x.nomor_karyawan ? ` (${x.nomor_karyawan})` : ""}` }))}
                petunjuk="Hanya karyawan aktif yang belum punya akun." />
            </div>
            <BilahAksi><TombolLink href="/admin/akun" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar><i className="ri-user-add-line" aria-hidden /> Buat akun</TombolKirim></BilahAksi>
          </FormAksi>
        </Kartu>
        <div className="space-y-4">
          <Info>Serahkan password sementara langsung kepada pemilik akun, jangan lewat grup chat. Admin tidak pernah bisa melihat password yang dipakai karyawan.</Info>
          <Info>Akun Admin dan Manajemen wajib memasang verifikasi 2 langkah (aplikasi authenticator) saat pertama masuk.</Info>
          <Tertunda kode="Q-ROLE">Persetujuan kedua untuk pemberian peran Admin belum ditetapkan KTU. Untuk sekarang, setiap pemberian peran tercatat di jejak audit.</Tertunda>
        </div>
      </div>
    </>
  );
}
