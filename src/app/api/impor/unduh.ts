import { metaPermintaan, penggunaApi } from "@/lib/auth";
import { jalankan } from "@/lib/services/jalankan";
import { AksesDitolak, Salah } from "@/lib/galat";
import type { Ktx } from "@/lib/services/konteks";

const teks = (pesan: string, status: number) =>
  new Response(pesan, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Unduhan khusus Admin untuk modul impor: sesi + MFA; izin `impor` diperiksa layanan (penolakan tercatat oleh jalankan). */
export async function unduhImpor(fn: (k: Ktx) => Promise<{ nama: string; tipe: string; isi: Buffer | string }>): Promise<Response> {
  const u = await penggunaApi();
  if (!u) return teks("Sesi tidak berlaku. Masuk lagi.", 401);
  try {
    const h = await jalankan(u, await metaPermintaan(), fn);
    const nama = h.nama.replace(/[^\w.\- ()]/g, "_");
    return new Response(new Uint8Array(typeof h.isi === "string" ? Buffer.from(h.isi, "utf8") : h.isi), {
      headers: {
        "Content-Type": h.tipe, "Content-Disposition": `attachment; filename="${nama}"; filename*=UTF-8''${encodeURIComponent(h.nama)}`,
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
      },
    });
  } catch (e) {
    if (e instanceof AksesDitolak) return teks("Hanya Admin yang dapat mengakses berkas impor.", 403);
    if (e instanceof Salah) return teks(e.message, 404);
    console.error(e);
    return teks("Unduhan gagal karena kesalahan sistem.", 500);
  }
}
