import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { penggunaSaatIni } from "@/lib/auth";
import { aksiKeluar, aksiMfa, siapkanSecretMfa } from "@/app/aksi/auth";
import { uriOtp } from "@/lib/totp";
import { FormAksi, Isian, TombolKirim } from "@/components/form";

export const metadata = { title: "Aktifkan verifikasi 2 langkah" };

export default async function AturMfa() {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  if (u.mfaAktif) redirect(u.mfaLolos ? "/" : "/mfa");
  const secret = await siapkanSecretMfa();
  // QR dibuat di server; secret tidak dikirim ke layanan luar mana pun.
  const qr = await QRCode.toDataURL(uriOtp(secret, u.loginId), { margin: 1, width: 220, color: { dark: "#111316", light: "#ffffff" } });
  return (
    <div className="rounded-3xl bg-white p-6 shadow-angkat ring-1 ring-ink-900/5 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight">Aktifkan verifikasi 2 langkah</h2>
      <p className="mt-1 text-sm text-ink-500">Wajib untuk akun {u.peran === "ADMIN" ? "Admin" : "Manajemen"}. Lakukan sekali saja.</p>
      <ol className="mt-5 space-y-4 text-sm text-ink-700">
        <li><b>1.</b> Pasang aplikasi authenticator di HP (mis. Google Authenticator atau Microsoft Authenticator).</li>
        <li><b>2.</b> Di aplikasi itu, pilih tambah akun lalu pindai kode ini:
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Kode QR untuk aplikasi authenticator" width={220} height={220} className="mx-auto mt-3 rounded-xl ring-1 ring-ink-100" />
          <details className="mt-2 text-center text-xs text-ink-500"><summary className="cursor-pointer">Tidak bisa memindai? Ketik kode ini</summary>
            <code className="mt-1 block select-all break-all font-mono text-ink-800">{secret}</code></details>
        </li>
        <li><b>3.</b> Masukkan 6 angka yang muncul di aplikasi:</li>
      </ol>
      <FormAksi aksi={aksiMfa} className="mt-3">
        <Isian label="Kode 6 angka" name="kode" wajib inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="block w-full min-h-14 rounded-button px-4 text-center font-mono text-2xl tracking-[0.4em] ring-1 ring-ink-200 focus:outline-none focus:ring-2 focus:ring-ink-900" />
        <TombolKirim besar className="w-full">Aktifkan</TombolKirim>
      </FormAksi>
      <form action={aksiKeluar} className="mt-4 text-center"><button className="text-sm text-ink-500 underline-offset-2 hover:underline">Batal dan keluar</button></form>
    </div>
  );
}
