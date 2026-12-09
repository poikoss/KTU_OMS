import { redirect } from "next/navigation";
import { penggunaSaatIni } from "@/lib/auth";
import { aksiKeluar, aksiMfa } from "@/app/aksi/auth";
import { FormAksi, Isian, TombolKirim } from "@/components/form";

export const metadata = { title: "Verifikasi 2 langkah" };

export default async function Mfa() {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  if (!u.mfaAktif) redirect("/mfa/atur");
  if (u.mfaLolos) redirect("/");
  return (
    <div className="rounded-3xl bg-white p-6 shadow-angkat ring-1 ring-ink-900/5 sm:p-8">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-ink-900 text-xl text-white"><i className="ri-shield-keyhole-line" aria-hidden /></span>
      <h2 className="text-2xl font-bold tracking-tight">Verifikasi 2 langkah</h2>
      <p className="mt-1 text-sm text-ink-500">Halo {u.nama}. Buka aplikasi authenticator di HP Anda dan masukkan 6 angka untuk KTU OMS.</p>
      <FormAksi aksi={aksiMfa} className="mt-6">
        <Isian label="Kode 6 angka" name="kode" wajib inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} className="block w-full min-h-14 rounded-button px-4 text-center font-mono text-2xl tracking-[0.4em] ring-1 ring-ink-200 focus:outline-none focus:ring-2 focus:ring-ink-900" autoFocus />
        <TombolKirim besar className="w-full">Verifikasi</TombolKirim>
      </FormAksi>
      <form action={aksiKeluar} className="mt-4 text-center"><button className="text-sm text-ink-500 underline-offset-2 hover:underline">Batal dan keluar</button></form>
    </div>
  );
}
