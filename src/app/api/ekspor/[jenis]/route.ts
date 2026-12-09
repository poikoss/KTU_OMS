import type { NextRequest } from "next/server";
import { metaPermintaan, penggunaApi } from "@/lib/auth";
import { jalankan } from "@/lib/services/jalankan";
import { susunLaporan } from "@/lib/services/laporan";
import { keCsv } from "@/lib/csv";
import { AksesDitolak, Salah } from "@/lib/galat";

// Ekspor CSV. Selalu dihitung ulang per permintaan (tidak di-cache), memeriksa sesi + MFA, izin `ekspor`,
// izin data, dan cakupan site/gudang di server. Setiap ekspor tercatat di jejak audit.
export const dynamic = "force-dynamic";

const teks = (pesan: string, status: number) =>
  new Response(pesan, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function GET(req: NextRequest, ctx: { params: Promise<{ jenis: string }> }) {
  const u = await penggunaApi();
  if (!u) return teks("Sesi tidak berlaku. Masuk lagi untuk mengekspor data.", 401);
  const { jenis } = await ctx.params;
  const sp = Object.fromEntries([...req.nextUrl.searchParams.entries()].map(([k, v]) => [k, v || undefined]));
  try {
    const h = await jalankan(u, await metaPermintaan(), (k) => susunLaporan(k, jenis, sp, "ekspor"));
    const nama = `ktu-${h.jenis}${h.periode ? `-${h.periode.dari}_${h.periode.sampai}` : ""}.csv`;
    return new Response(keCsv(h.kolom, h.baris), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${nama}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AksesDitolak) return teks("Anda tidak punya izin mengekspor data ini.", 403);
    if (e instanceof Salah) return teks(e.message, 400);
    console.error(e);
    return teks("Ekspor gagal karena kesalahan sistem.", 500);
  }
}
