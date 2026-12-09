import { Kosong, TombolLink } from "@/components/ui";

export const metadata = { title: "Tidak ditemukan" };
/** Dipakai bila halaman internal memanggil notFound(): dokumen tidak ada, ID tidak sah, atau di luar cakupan akun. */
export default function TidakDitemukan() {
  return (
    <div className="mx-auto max-w-lg pt-10">
      <Kosong ikon="ri-file-search-line" judul="Data tidak ditemukan"
        teks="Dokumen atau halaman ini tidak ada, tautannya keliru, atau berada di luar lokasi yang ditugaskan untuk akun Anda."
        aksi={<TombolLink href="/" ikon="ri-home-5-line">Kembali ke beranda</TombolLink>} />
    </div>
  );
}
