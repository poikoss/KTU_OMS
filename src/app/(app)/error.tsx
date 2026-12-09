"use client";
// Batas galat halaman internal. Pesan asli galat server TIDAK ditampilkan (Next hanya meneruskan `digest`);
// kode rujukan membantu Admin mencocokkan dengan log server tanpa membocorkan detail.
import { useEffect } from "react";
import Link from "next/link";
import { kelasTombol } from "@/components/ui";

export default function Galat({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-lg pt-10">
      <div role="alert" className="flex flex-col items-center rounded-2xl bg-white px-6 py-12 text-center shadow-md">
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-2xl text-ktu-red"><i className="ri-error-warning-line" aria-hidden /></span>
        <h1 className="text-lg font-semibold text-primary">Halaman ini gagal dimuat</h1>
        <p className="mt-1 max-w-sm text-sm text-gray-600">Terjadi kesalahan di server. Data Anda tidak berubah oleh kesalahan ini. Coba muat ulang; bila terus terjadi, laporkan ke Admin beserta kode rujukan di bawah.</p>
        {digest && <p className="mt-3 rounded-lg bg-gray-100 px-3 py-1.5 font-mono text-xs text-gray-600">Kode rujukan: {digest}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => retry()} className={kelasTombol("utama")}><i className="ri-refresh-line" aria-hidden /> Coba lagi</button>
          <Link href="/" className={kelasTombol("garis")}><i className="ri-home-5-line" aria-hidden /> Ke beranda</Link>
        </div>
      </div>
    </div>
  );
}
