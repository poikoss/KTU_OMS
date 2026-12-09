import type { NextRequest } from "next/server";
import { jenisSah } from "@/lib/impor/jenis";
import { templat } from "@/lib/impor/templat";
import { wajibIzin } from "@/lib/services/konteks";
import { Salah } from "@/lib/galat";
import { unduhImpor } from "../../unduh";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, ctx: { params: Promise<{ jenis: string }> }) {
  const { jenis } = await ctx.params;
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  return unduhImpor(async (k) => {
    await wajibIzin(k, "impor");
    if (!jenisSah(jenis)) throw new Salah("Jenis templat tidak dikenal.");
    return templat(jenis, format);
  });
}
