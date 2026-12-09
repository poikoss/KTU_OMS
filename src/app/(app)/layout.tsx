import { cookies } from "next/headers";
import { wajibMasuk, metaPermintaan } from "@/lib/auth";
import { navUntuk } from "@/lib/navigasi";
import { COOKIE_SIDEBAR } from "@/lib/tampilan";
import { jalankan } from "@/lib/services/jalankan";
import { daftarAjuan } from "@/lib/services/beranda";
import { Shell } from "@/components/shell";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const u = await wajibMasuk();
  const ajuan = await jalankan(u, await metaPermintaan(), (k) => daftarAjuan(k));
  const sidebarTutup = (await cookies()).get(COOKIE_SIDEBAR)?.value === "tutup";
  return (
    <Shell nav={navUntuk(u)} nama={u.nama} peran={u.peran} jumlahAjuan={ajuan.filter((a) => a.bolehPutus).length} sidebarTutup={sidebarTutup}>
      {children}
    </Shell>
  );
}
