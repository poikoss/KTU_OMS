import { berkasAsli } from "@/lib/services/impor";
import { unduhImpor } from "../../unduh";

export const dynamic = "force-dynamic";
// Berkas asli dikirim apa adanya sebagai lampiran (tidak pernah ditampilkan/dijalankan di browser).
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return unduhImpor(async (k) => {
    const b = await berkasAsli(k, id);
    return { nama: b.nama, tipe: "application/octet-stream", isi: b.isi };
  });
}
