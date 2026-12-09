import Link from "next/link";
import { Logo } from "@/components/merek";
import { kelasTombol } from "@/components/ui";

export const metadata = { title: "Halaman tidak ditemukan" };
/** URL yang sama sekali tidak dikenal (di luar rute aplikasi). Tidak memerlukan sesi; tidak menampilkan menu. */
export default function HalamanTidakAda() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 text-center">
      <Logo lebar={110} />
      <p className="mt-10 text-sm font-semibold uppercase tracking-widest text-ktu-red">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-primary sm:text-3xl">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-md text-gray-600">Alamat yang Anda buka tidak ada di KTU Operations. Periksa kembali tautannya.</p>
      <Link href="/" className={`${kelasTombol("utama")} mt-8`}><i className="ri-home-5-line" aria-hidden /> Ke beranda</Link>
    </main>
  );
}
