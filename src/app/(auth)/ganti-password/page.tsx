import { redirect } from "next/navigation";
import { penggunaSaatIni } from "@/lib/auth";
import { aksiGantiPassword } from "@/app/aksi/auth";
import { FormAksi, Isian, TombolKirim } from "@/components/form";

export const metadata = { title: "Ganti password" };

export default async function GantiPassword() {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  return (
    <div className="rounded-3xl bg-white p-6 shadow-angkat ring-1 ring-ink-900/5 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight">{u.wajibGanti ? "Buat password baru" : "Ganti password"}</h2>
      <p className="mt-1 text-sm text-ink-500">
        {u.wajibGanti ? "Anda masuk dengan password sementara. Buat password Anda sendiri sebelum melanjutkan." : "Password baru berlaku untuk masuk berikutnya."}
      </p>
      <FormAksi aksi={aksiGantiPassword} className="mt-6">
        <input type="text" name="username" autoComplete="username" defaultValue={u.loginId} hidden readOnly />
        <Isian label={u.wajibGanti ? "Password sementara" : "Password lama"} name="lama" type="password" wajib autoComplete="current-password" />
        <Isian label="Password baru" name="baru" type="password" wajib minLength={8} autoComplete="new-password" petunjuk="Minimal 8 karakter. Jangan pakai ID login atau tanggal lahir." />
        <Isian label="Ulangi password baru" name="ulang" type="password" wajib minLength={8} autoComplete="new-password" />
        <TombolKirim besar className="w-full">Simpan password</TombolKirim>
      </FormAksi>
    </div>
  );
}
