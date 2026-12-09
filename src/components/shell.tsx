import Link from "next/link";
import { Logo } from "./merek";
import { Kerangka, MenuAkun, NavTautan } from "./shell-klien";
import { tombolBulat } from "./ui";
import type { GrupNav } from "@/lib/navigasi";

const LABEL_PERAN = { ADMIN: "Admin", MANAJEMEN: "Manajemen", KARYAWAN: "Karyawan" } as const;

function DaftarNav({ nav, jumlahAjuan }: { nav: GrupNav[]; jumlahAjuan: number }) {
  return (
    <nav className="space-y-5" aria-label="Menu utama">
      {nav.map((g) => (
        <div key={g.judul || "utama"}>
          {g.judul && <p className="nav-judul mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.judul}</p>}
          {g.judul && <hr className="nav-garis mx-2 mb-2 hidden border-gray-100" aria-hidden />}
          <ul className="space-y-0.5">
            {g.item.map((i) => (
              <li key={i.href}><NavTautan href={i.href} ikon={i.ikon} label={i.label} lencana={i.href === "/persetujuan" ? jumlahAjuan : 0} /></li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Logo KTU dengan tanda geometris samar di belakangnya, seperti logo Noisecore (lingkaran + dua belah ketupat, opacity-10). */
function Merek() {
  return (
    <Link href="/" aria-label="Beranda KTU OMS" className="flex items-center gap-3">
      <span className="relative flex items-center">
        <span className="pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 opacity-10" aria-hidden>
          <span className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rotate-45 border-[3px] border-primary" />
          <span className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 -rotate-45 border-[3px] border-primary" />
          <span className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-primary" />
        </span>
        <Logo lebar={64} className="relative" />
      </span>
      <span className="hidden text-lg font-bold uppercase text-primary sm:block" style={{ letterSpacing: "-0.05em" }}>Operations</span>
    </Link>
  );
}

export function Shell({ nav, nama, peran, jumlahAjuan, sidebarTutup, children }: {
  nav: GrupNav[]; nama: string; peran: keyof typeof LABEL_PERAN; jumlahAjuan: number; sidebarTutup: boolean; children: React.ReactNode;
}) {
  const adaPersetujuan = nav.some((g) => g.item.some((i) => i.href === "/persetujuan"));
  const header = (
    <>
      <Merek />
      <div className="ml-auto flex items-center gap-3">
        {adaPersetujuan && (
          <Link href="/persetujuan" className={`relative ${tombolBulat}`} title="Persetujuan"
            aria-label={jumlahAjuan ? `Persetujuan, ${jumlahAjuan} menunggu` : "Persetujuan"}>
            <i className="ri-checkbox-multiple-line" aria-hidden />
            {jumlahAjuan > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-ktu-red text-xs text-white">{jumlahAjuan}</span>}
          </Link>
        )}
        <span className="hidden text-right leading-tight md:block">
          <span className="block text-sm font-medium">{nama}</span>
          <span className="block text-xs text-gray-500">{LABEL_PERAN[peran]}</span>
        </span>
        <MenuAkun nama={nama} peran={LABEL_PERAN[peran]} />
      </div>
    </>
  );
  return (
    <Kerangka header={header} nav={<DaftarNav nav={nav} jumlahAjuan={jumlahAjuan} />} sidebarTutup={sidebarTutup}>
      {children}
    </Kerangka>
  );
}
