import { keCsv } from "@/lib/csv";
import { laporanKesalahan } from "@/lib/services/impor";
import { unduhImpor } from "../../unduh";

export const dynamic = "force-dynamic";
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return unduhImpor(async (k) => {
    const l = await laporanKesalahan(k, id);
    return { nama: l.nama, tipe: "text/csv; charset=utf-8", isi: keCsv(l.kolom, l.baris) };
  });
}
