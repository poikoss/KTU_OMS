import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/*
 * Komponen dasar halaman internal, mengikuti kelas Noisecore (index.html & js/app.js):
 *  kartu   → bg-white rounded-lg(16px) shadow-md
 *  tombol  → BTN_PRIMARY / BTN_OUTLINE, rounded-button 8px, font-medium
 *  ikon    → w-10 h-10 rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200
 *  chip    → px-3 py-1 text-xs rounded-full
 * Merah KTU dipakai sebagai aksen (lencana, penanda aktif, tindakan penting).
 */

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

/** Tombol ikon bulat Noisecore (#userButton, #cartButton). */
export const tombolBulat = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition-colors hover:bg-gray-200 hover:text-primary";

export function Kartu({ children, className = "", judul, aksi, id }: { children: ReactNode; className?: string; judul?: ReactNode; aksi?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx("scroll-mt-24 rounded-2xl bg-white shadow-md", className)}>
      {(judul || aksi) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-primary">{judul}</h2>
          {aksi}
        </header>
      )}
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}

/**
 * Kepala halaman. Satu pola untuk daftar, detail, dan formulir:
 * tautan kembali → judul (+ status di sampingnya) → keterangan; aksi rata kanan (turun ke bawah di HP).
 */
export function JudulHalaman({ judul, sub, aksi, kembali, status }: { judul: ReactNode; sub?: ReactNode; aksi?: ReactNode; kembali?: { href: string; label: string }; status?: ReactNode }) {
  return (
    <div className="mb-6 animate-masuk sm:mb-8">
      {kembali && (
        <Link href={kembali.href} className="tanpa-cetak mb-3 inline-flex min-h-8 items-center gap-1 text-sm text-gray-600 transition-colors hover:text-primary">
          <i className="ri-arrow-left-line" aria-hidden /> {kembali.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="break-words text-2xl font-bold text-primary sm:text-3xl">{judul}</h1>
            {status}
          </div>
          {sub && <div className="mt-2 text-gray-600">{sub}</div>}
        </div>
        {aksi && <div className="tanpa-cetak flex flex-wrap items-center gap-3">{aksi}</div>}
      </div>
    </div>
  );
}

/**
 * Bilah aksi formulir: menempel di bawah layar selama formulir digulir, berlatar sendiri
 * sehingga tidak menutupi isian. Tombol utama di kanan (Noisecore), batal/kembali di kiri.
 */
export function BilahAksi({ children, catatan }: { children: ReactNode; catatan?: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur pb-aman sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-2xl lg:border lg:shadow-md">
      <div className="flex items-center justify-between gap-3">
        {catatan ? <p className="hidden text-xs text-gray-500 sm:block">{catatan}</p> : <span className="hidden sm:block" />}
        {/* HP: satu baris, tombol terakhir (aksi utama) mengisi sisa lebar agar bilah tetap pendek. */}
        <div className="flex w-full items-center gap-3 sm:w-auto [&>*:last-child]:flex-1 sm:[&>*:last-child]:flex-none">{children}</div>
      </div>
    </div>
  );
}

/** Tata letak detail: isi utama di kiri, panel ringkas (status, keputusan, tindakan) di kanan pada layar lebar. */
export function TataDetail({ utama, samping }: { utama: ReactNode; samping?: ReactNode }) {
  if (!samping) return <div className="space-y-5">{utama}</div>;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-3">
      <div className="min-w-0 space-y-5 xl:col-span-2">{utama}</div>
      <aside className="min-w-0 space-y-5 xl:sticky xl:top-24">{samping}</aside>
    </div>
  );
}

const GAYA_TOMBOL = {
  utama: "bg-primary text-white hover:bg-primary/90",
  merah: "bg-ktu-red text-white hover:bg-ktu-red/90",
  garis: "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50",
  halus: "bg-gray-100 text-gray-700 hover:bg-gray-200",
  bahaya: "bg-white border border-ktu-red text-ktu-red hover:bg-ktu-red/5",
} as const;
export type GayaTombol = keyof typeof GAYA_TOMBOL;
export const kelasTombol = (gaya: GayaTombol = "utama", besar = false) =>
  cx("inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-button px-6 py-2.5 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
    besar && "min-h-12 px-8 py-3 text-base", GAYA_TOMBOL[gaya]);

export function TombolLink({ href, children, gaya = "utama", ikon, className = "" }: { href: string; children: ReactNode; gaya?: GayaTombol; ikon?: string; className?: string }) {
  return (
    <Link href={href} className={cx(kelasTombol(gaya), className)}>
      {ikon && <i className={ikon} aria-hidden />} {children}
    </Link>
  );
}

const STATUS: Record<string, [string, string]> = {
  DRAF: ["Draf", "bg-gray-100 text-gray-700"],
  BERLAKU: ["Berlaku", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  DIGANTI: ["Diganti", "bg-gray-100 text-gray-500 line-through"],
  KOREKSI_DIAJUKAN: ["Koreksi diajukan", "bg-amber-50 text-amber-800 ring-1 ring-amber-200"],
  DIAJUKAN: ["Menunggu persetujuan", "bg-amber-50 text-amber-800 ring-1 ring-amber-200"],
  DISETUJUI: ["Disetujui", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  TERBIT: ["Terbit", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  DITOLAK: ["Ditolak", "bg-ktu-red-50 text-ktu-red-800 ring-1 ring-ktu-red-100"],
  DIBATALKAN: ["Dibatalkan", "bg-gray-100 text-gray-500 line-through"],
  DITUTUP: ["Ditutup", "bg-gray-100 text-gray-600"],
  DIKIRIM: ["Dalam perjalanan", "bg-sky-50 text-sky-800 ring-1 ring-sky-200"],
  DITERIMA: ["Diterima", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  PERSIAPAN: ["Persiapan", "bg-gray-100 text-gray-700"],
  AKTIF: ["Aktif", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  NONAKTIF: ["Nonaktif", "bg-gray-100 text-gray-500"],
  MASUK: ["Masuk", "bg-emerald-50 text-emerald-800"],
  KELUAR: ["Keluar", "bg-orange-50 text-orange-800"],
  PENYESUAIAN: ["Penyesuaian", "bg-violet-50 text-violet-800"],
  PEMBALIKAN: ["Pembalikan", "bg-gray-100 text-gray-700"],
  BERHASIL: ["Berhasil", "bg-emerald-50 text-emerald-800"],
  GAGAL: ["Gagal", "bg-ktu-red-50 text-ktu-red-800"],
  TERVALIDASI: ["Menunggu konfirmasi", "bg-amber-50 text-amber-800 ring-1 ring-amber-200"],
  DIIMPOR: ["Sudah diimpor", "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"],
  VALID: ["Valid", "bg-sky-50 text-sky-800"],
  KARANTINA: ["Karantina", "bg-amber-50 text-amber-800"],
};
/** Label status yang sama dengan chip Lencana (dipakai juga untuk sumbu grafik laporan). */
export const labelStatus = (status: string) => STATUS[status]?.[0] ?? status;
/** Chip status (pola chip Noisecore: px-3 py-1 text-xs rounded-full). */
export function Lencana({ status, label }: { status: string; label?: string }) {
  const [teks, gaya] = STATUS[status] ?? [status, "bg-gray-100 text-gray-700"];
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium", gaya)}>{label ?? teks}</span>;
}

/** Penanda fitur yang aturannya belum diputuskan KTU. */
export function Tertunda({ children, kode }: { children: ReactNode; kode?: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <i className="ri-time-line mt-0.5 text-base" aria-hidden />
      <div><span className="font-semibold">Menunggu keputusan KTU{kode ? ` (${kode})` : ""}.</span> {children}</div>
    </div>
  );
}

export function Info({ children, nada = "netral" }: { children: ReactNode; nada?: "netral" | "baik" | "bahaya" }) {
  const g = { netral: "border-gray-200 bg-white text-gray-700", baik: "border-emerald-200 bg-emerald-50 text-emerald-900", bahaya: "border-ktu-red-100 bg-ktu-red-50 text-ktu-red-800" }[nada];
  const ik = { netral: "ri-information-line", baik: "ri-checkbox-circle-line", bahaya: "ri-error-warning-line" }[nada];
  return <div role={nada === "bahaya" ? "alert" : "status"} className={cx("flex gap-3 rounded-xl border px-4 py-3 text-sm", g)}><i className={cx(ik, "mt-0.5 text-base")} aria-hidden /><div className="min-w-0">{children}</div></div>;
}

export function Kosong({ judul, teks, aksi, ikon = "ri-inbox-line" }: { judul: string; teks?: string; aksi?: ReactNode; ikon?: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-2xl text-gray-500"><i className={ikon} aria-hidden /></span>
      <p className="text-lg font-semibold text-primary">{judul}</p>
      {teks && <p className="mt-1 max-w-sm text-sm text-gray-600">{teks}</p>}
      {aksi && <div className="mt-6">{aksi}</div>}
    </div>
  );
}

/** Kartu angka (pola .membership-card Noisecore: terangkat saat hover; varian gelap = kartu "Pro"). */
export function Statistik({ label, nilai, ikon, href, catatan, aksen = false }: { label: string; nilai: ReactNode; ikon: string; href?: string; catatan?: string; aksen?: boolean }) {
  const isi = (
    <div className={cx("@container group relative h-full min-w-0 rounded-2xl p-4 shadow-md transition-[transform,box-shadow] duration-300 sm:p-6",
      aksen ? "bg-primary text-white" : "bg-white text-primary", href && "hover:-translate-y-1 hover:shadow-xl")}>
      <div className="flex items-start justify-between gap-2">
        <p className={cx("min-w-0 text-xs leading-snug sm:text-sm", aksen ? "text-gray-300" : "text-gray-500")}>{label}</p>
        <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base transition-colors sm:h-10 sm:w-10 sm:text-lg", aksen ? "bg-white/10 text-white" : "bg-gray-100 text-primary group-hover:text-ktu-red")}><i className={ikon} aria-hidden /></span>
      </div>
      {/* Angka mengecil hanya bila tidak muat di lebar kartu (lihat .angka-pas). */}
      <p className="angka angka-pas mt-1 text-3xl font-bold [--ukuran-angka:var(--text-3xl)] sm:text-4xl sm:[--ukuran-angka:var(--text-4xl)]"
        style={typeof nilai === "string" ? ({ "--n-angka": nilai.length } as CSSProperties) : undefined}>{nilai}</p>
      {catatan && <p className={cx("mt-2 text-xs sm:text-sm", aksen ? "text-gray-300" : "text-gray-500")}>{catatan}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{isi}</Link> : isi;
}

/** Pasangan label–nilai untuk halaman detail. */
export function Rincian({ data }: { data: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-sm text-gray-500">{k}</dt>
          <dd className="mt-0.5 break-words font-medium text-primary">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface Kolom<T> { judul: string; isi: (r: T) => ReactNode; kanan?: boolean; lebar?: string; sembunyiHp?: boolean }

/**
 * Daftar responsif: tabel di layar lebar, kartu bertumpuk di HP.
 * Tidak ada gulir horizontal yang tidak disengaja.
 */
export function Daftar<T>({ baris, kolom, kunci, href, kartu, kosong, judul, aksi, kaki, padat }: {
  baris: T[]; kolom: Kolom<T>[]; kunci: (r: T) => string; href?: (r: T) => string;
  kartu?: (r: T) => ReactNode; kosong?: ReactNode;
  /** Judul kartu tabel (mis. "Barang (3)") — membuat tabel tampil seperti Kartu lain di halaman detail. */
  judul?: ReactNode; aksi?: ReactNode; kaki?: ReactNode;
  /** Tabel lebar (laporan): sel lebih rapat agar lebih banyak kolom muat tanpa digeser. */
  padat?: boolean;
}) {
  if (!baris.length && !judul) return <>{kosong ?? <Kosong judul="Belum ada data" />}</>;
  if (!baris.length) return <Kartu judul={judul} aksi={aksi}><p className="text-sm text-gray-500">{kosong ?? "Belum ada data."}</p></Kartu>;
  return (
    <section className={judul ? "overflow-hidden md:rounded-2xl md:bg-white md:shadow-md" : undefined}>
      {judul && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-0 md:border-b md:border-gray-100 md:px-6 md:py-4">
          <h2 className="text-lg font-semibold text-primary">{judul}</h2>{aksi}
        </header>
      )}
      <div className={cx("relative hidden overflow-x-auto md:block", !judul && "rounded-2xl bg-white shadow-md")}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              {kolom.map((k) => <th key={k.judul} className={cx(padat ? "px-3 py-3 first:pl-6 last:pr-6" : "px-6 py-3", "font-medium", k.kanan && "text-right", k.lebar)}>{k.judul}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {baris.map((r) => (
              <tr key={kunci(r)} className="text-gray-700 transition-colors hover:bg-gray-50">
                {kolom.map((k, i) => (
                  <td key={k.judul} className={cx(padat ? "px-3 py-3 first:pl-6 last:pr-6" : "px-6 py-4", "align-top", k.kanan && "angka text-right")}>
                    {i === 0 && href ? <Link href={href(r)} className="font-semibold text-primary transition-colors hover:text-ktu-red">{k.isi(r)}</Link> : k.isi(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {baris.map((r) => {
          const isi = kartu ? kartu(r) : (
            <div className="space-y-2">
              <div className="font-semibold text-primary">{kolom[0].isi(r)}</div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                {kolom.slice(1).filter((k) => !k.sembunyiHp).map((k) => (
                  <div key={k.judul} className="min-w-0"><dt className="text-xs text-gray-500">{k.judul}</dt><dd className={cx("break-words text-gray-800", k.kanan && "angka")}>{k.isi(r)}</dd></div>
                ))}
              </dl>
            </div>
          );
          return (
            <li key={kunci(r)}>
              {href ? (
                <Link href={href(r)} className="block rounded-2xl bg-white p-4 shadow-md transition-shadow active:shadow-sm">{isi}</Link>
              ) : <div className="rounded-2xl bg-white p-4 shadow-md">{isi}</div>}
            </li>
          );
        })}
      </ul>
      {kaki && <div className="mt-3 md:mt-0 md:border-t md:border-gray-100 md:px-6 md:py-4">{kaki}</div>}
    </section>
  );
}

export interface Langkah { label: string; oleh?: string | null; waktu?: string | Date | null; catatan?: string | null; nada?: "baik" | "bahaya" | "tunggu" | "netral" }

/** Riwayat singkat dokumen (diajukan → diputus → …), hanya dari kolom yang ada di dokumen itu. */
export function Linimasa({ langkah, format }: { langkah: Langkah[]; format: (w: string | Date) => string }) {
  const warna = { baik: "bg-emerald-500", bahaya: "bg-ktu-red", tunggu: "bg-amber-400", netral: "bg-gray-300" };
  return (
    <ol className="relative space-y-4 border-l border-gray-200 pl-5">
      {langkah.map((l, i) => (
        <li key={i} className="relative">
          <span className={cx("absolute -left-[1.6rem] top-1 h-3 w-3 rounded-full ring-4 ring-white", warna[l.nada ?? "netral"])} aria-hidden />
          <p className="text-sm font-medium text-primary">{l.label}</p>
          {(l.oleh || l.waktu) && <p className="text-xs text-gray-500">{[l.oleh, l.waktu ? format(l.waktu) : null].filter(Boolean).join(" · ")}</p>}
          {l.catatan && <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{l.catatan}</p>}
        </li>
      ))}
    </ol>
  );
}
