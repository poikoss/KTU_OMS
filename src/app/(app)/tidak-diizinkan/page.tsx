import { Kosong, TombolLink } from "@/components/ui";

export const metadata = { title: "Tidak diizinkan" };
export default function TidakDiizinkan() {
  return (
    <div className="mx-auto max-w-lg pt-10">
      <Kosong ikon="ri-lock-2-line" judul="Halaman ini bukan untuk akun Anda"
        teks="Akun Anda tidak punya izin untuk membuka halaman atau melakukan tindakan ini. Bila menurut Anda ini perlu untuk pekerjaan Anda, minta Admin memeriksa hak akses Anda. Percobaan ini tercatat."
        aksi={<TombolLink href="/" ikon="ri-home-5-line">Kembali ke beranda</TombolLink>} />
    </div>
  );
}
