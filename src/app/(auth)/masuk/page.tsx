import { redirect } from "next/navigation";
import { penggunaSaatIni } from "@/lib/auth";
import { aksiMasuk } from "@/app/aksi/auth";
import { FormAksi, Isian, TombolKirim } from "@/components/form";

export const metadata = { title: "Masuk" };

export default async function Masuk() {
  const u = await penggunaSaatIni();
  if (u && !u.wajibGanti && (u.mfaLolos || u.peran === "KARYAWAN")) redirect("/");
  return (
    <div className="rounded-3xl bg-white p-6 shadow-angkat ring-1 ring-ink-900/5 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight">Masuk</h2>
      <p className="mt-1 text-sm text-ink-500">Gunakan ID login dari Admin. Tidak perlu email.</p>
      <FormAksi aksi={aksiMasuk} className="mt-6">
        <Isian label="ID login" name="loginId" wajib autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="contoh: budi.gudang" />
        <Isian label="Password" name="password" type="password" wajib autoComplete="current-password" />
        <TombolKirim besar className="w-full">Masuk <i className="ri-arrow-right-line" aria-hidden /></TombolKirim>
      </FormAksi>
      <div className="mt-6 space-y-2.5 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">
        <p><i className="ri-question-line mr-1" aria-hidden /> Lupa password?</p>
        <p>Admin akan memeriksa identitas Anda lalu memberi password sementara.</p>
      </div>
    </div>
  );
}
