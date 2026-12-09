"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cx, tombolBulat } from "./ui";
import { aksiKeluar } from "@/app/aksi/auth";
import { PenampungToast } from "./toast";
import { COOKIE_SIDEBAR } from "@/lib/tampilan";

function aktif(path: string, href: string) {
  const h = href.split("?")[0];
  if (h === "/") return path === "/";
  // Jalur yang lebih spesifik (mis. /stok/masuk) tidak ikut menyalakan /stok.
  return path === h || (path.startsWith(h + "/") && !["/stok"].includes(h));
}

/** Titik berdenyut saat halaman tujuan sedang dimuat (pengganti loading.tsx, yang akan mengubah 404 menjadi soft-404 200). */
function TandaMuat() {
  const { pending } = useLinkStatus();
  return pending ? <><i className="ri-loader-4-line nav-muat animate-spin text-sm text-gray-400" aria-hidden /><span className="sr-only">Memuat…</span></> : null;
}

/** Tautan menu: teks abu-abu yang menggelap saat hover, seperti nav Noisecore; aktif ditandai garis merah KTU. */
export function NavTautan({ href, ikon, label, lencana = 0 }: { href: string; ikon: string; label: string; lencana?: number }) {
  const on = aktif(usePathname(), href);
  return (
    <Link href={href} aria-current={on ? "page" : undefined} title={label}
      className={cx("nav-tautan group relative flex min-h-9 items-center gap-3 rounded-button px-3 text-sm transition-colors",
        on ? "bg-gray-100 font-medium text-primary" : "text-gray-600 hover:bg-gray-50 hover:text-primary")}>
      {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-ktu-red" aria-hidden />}
      <span className="relative flex shrink-0">
        <i className={cx(on ? ikon.replace("-line", "-fill") : ikon, "text-lg", on ? "text-ktu-red" : "text-gray-400 transition-colors group-hover:text-primary")} aria-hidden />
        {lencana > 0 && <span className="nav-titik absolute -right-1 -top-0.5 hidden h-2 w-2 rounded-full bg-ktu-red ring-2 ring-white" aria-hidden />}
      </span>
      <span className="nav-label flex-1 truncate">{label}</span>
      <TandaMuat />
      {lencana > 0 && <span className="nav-lencana flex h-5 min-w-5 items-center justify-center rounded-full bg-ktu-red px-1.5 text-xs text-white">{lencana}</span>}
    </Link>
  );
}

const KUNCI_GRUP = "ktu_nav_grup";
function langganGrup(cb: () => void) {
  window.addEventListener(KUNCI_GRUP, cb); window.addEventListener("storage", cb);
  return () => { window.removeEventListener(KUNCI_GRUP, cb); window.removeEventListener("storage", cb); };
}

/**
 * Grup menu. Bila `lipat`, judulnya menjadi tombol buka/tutup; grup yang memuat halaman aktif selalu
 * terbuka. Pilihan pengguna diingat di localStorage (hanya tampilan, bukan hak akses).
 */
export function GrupLipat({ judul, hrefs, lipat, children }: { judul: string; hrefs: string[]; lipat: boolean; children: ReactNode }) {
  const path = usePathname();
  const memuatAktif = hrefs.some((h) => aktif(path, h));
  const simpanan = useSyncExternalStore(langganGrup, () => localStorage.getItem(KUNCI_GRUP) ?? "{}", () => "{}");
  let pilihan: boolean | undefined;
  try { const v = JSON.parse(simpanan)[judul]; if (typeof v === "boolean") pilihan = v; } catch { /* abaikan */ }
  const buka = !lipat || memuatAktif || (pilihan ?? false);
  // Menu dirender dua kali (sidebar & laci HP): id harus unik per instance.
  const id = `grup-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const ubah = () => {
    try { const s = JSON.parse(localStorage.getItem(KUNCI_GRUP) ?? "{}"); s[judul] = !buka; localStorage.setItem(KUNCI_GRUP, JSON.stringify(s)); } catch { /* abaikan */ }
    window.dispatchEvent(new Event(KUNCI_GRUP));
  };
  const kelasJudul = "nav-judul px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400";
  return (
    <>
      {lipat ? (
        <button type="button" onClick={ubah} disabled={memuatAktif} aria-expanded={buka} aria-controls={id}
          className={cx(kelasJudul, "mb-1 flex min-h-8 w-full items-center justify-between rounded-button transition-colors hover:text-primary disabled:cursor-default disabled:hover:text-gray-400")}>
          {judul}<i className={cx("ri-arrow-down-s-line text-base transition-transform", !buka && "-rotate-90", memuatAktif && "opacity-0")} aria-hidden />
        </button>
      ) : <p className={cx(kelasJudul, "mb-1.5")}>{judul}</p>}
      <div id={id} className={cx("nav-grup-isi", !buka && "hidden")}>{children}</div>
    </>
  );
}

/**
 * Kerangka aplikasi. Satu tombol ☰:
 *  - layar lebar (≥1024px): sidebar penuh ↔ rail ikon (label jadi tooltip), keadaannya diingat di cookie;
 *  - HP/tablet: membuka laci navigasi (pola #nc-drawer Noisecore) dari kiri.
 */
export function Kerangka({ header, nav, sidebarTutup, children }: { header: ReactNode; nav: ReactNode; sidebarTutup: boolean; children: ReactNode }) {
  const path = usePathname();
  const [tutup, setTutup] = useState(sidebarTutup);
  // Laci HP terbuka hanya untuk jalur tempat ia dibuka: pindah halaman otomatis menutupnya.
  const [laciDi, setLaciDi] = useState<string | null>(null);
  const laci = laciDi === path;
  const tutupLaci = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.body.style.overflow = laci ? "hidden" : "";
    if (laci) tutupLaci.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setLaciDi(null);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [laci]);

  const alihkan = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      const v = !tutup;
      setTutup(v);
      document.cookie = `${COOKIE_SIDEBAR}=${v ? "tutup" : "buka"}; path=/; max-age=31536000; samesite=lax`;
    } else setLaciDi(laci ? null : path);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gray-50 font-nc text-primary">
      <header className="tanpa-cetak sticky top-0 z-50 bg-white shadow-sm" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="flex h-16 items-center gap-4 px-4 sm:px-6">
          <button type="button" onClick={alihkan} className={tombolBulat} aria-label="Menu navigasi" aria-controls="sidebar">
            <i className="ri-menu-line" aria-hidden />
          </button>
          {header}
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar desktop: bisa dilipat */}
        <aside id="sidebar" aria-label="Navigasi" data-rail={tutup ? "ya" : undefined}
          className={cx("sidebar tanpa-cetak sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 overflow-hidden border-r border-gray-100 bg-white transition-[width] duration-300 ease-out lg:block",
            tutup ? "w-[4.5rem]" : "w-64")}>
          <div className={cx("sidebar-gulir h-full overflow-y-auto overflow-x-hidden py-5", tutup ? "w-[4.5rem] px-3" : "w-64 px-4")}>{nav}</div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-12 pt-8 sm:px-6 lg:px-8">{children}</main>
          <footer className="tanpa-cetak border-t border-gray-200">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-sm text-gray-500 sm:px-6 lg:px-8">
              <span>© PT Karya Terang Utama · KTU Operations</span>
              <span>Data perusahaan bersifat rahasia</span>
            </div>
          </footer>
        </div>
      </div>

      <PenampungToast />

      {/* Laci HP/tablet (pola #nc-drawer: bg-black/50, panel putih shadow-xl, kepala p-6) */}
      <div className={cx("tanpa-cetak fixed inset-0 z-[60] overflow-hidden transition-[opacity,visibility] duration-200 lg:hidden", laci ? "visible opacity-100" : "pointer-events-none invisible opacity-0")}
        aria-hidden={!laci} inert={!laci}>
        <div className="absolute inset-0 bg-black/50" onClick={() => setLaciDi(null)} />
        <div role="dialog" aria-modal="true" aria-label="Menu"
          className={cx("absolute inset-y-0 left-0 flex w-[85%] max-w-sm flex-col bg-white shadow-xl transition-transform duration-300 ease-out", laci ? "translate-x-0" : "-translate-x-full")}>
          <div className="border-b border-gray-100" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <div className="flex items-center justify-between p-6">
              <h3 className="text-xl font-bold">Menu</h3>
              <button ref={tutupLaci} type="button" onClick={() => setLaciDi(null)} className={tombolBulat} aria-label="Tutup menu"><i className="ri-close-line" aria-hidden /></button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{nav}</div>
        </div>
      </div>
    </div>
  );
}

/** Tombol akun di header (#userButton Noisecore) dengan panel kecil: ganti password, keluar. */
export function MenuAkun({ nama, peran }: { nama: string; peran: string }) {
  const path = usePathname();
  // Menu terbuka hanya di jalur tempat ia dibuka.
  const [bukaDi, setBukaDi] = useState<string | null>(null);
  const buka = bukaDi === path;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!buka) return;
    const luar = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setBukaDi(null); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBukaDi(null);
    document.addEventListener("mousedown", luar); window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", luar); window.removeEventListener("keydown", esc); };
  }, [buka]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setBukaDi(buka ? null : path)} aria-expanded={buka} aria-haspopup="menu" className={tombolBulat}>
        <i className="ri-user-line" aria-hidden />
        <span className="sr-only">Menu akun {nama}</span>
      </button>
      {buka && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-64 animate-masuk overflow-hidden rounded-2xl bg-white shadow-lg">
          <div className="border-b border-gray-100 p-4">
            <p className="truncate font-semibold">{nama}</p>
            <p className="text-sm text-gray-500">{peran}</p>
          </div>
          <div className="p-2">
            <Link role="menuitem" href="/ganti-password" className="flex min-h-10 items-center gap-3 rounded-button px-3 text-sm text-gray-700 transition-colors hover:bg-gray-100 hover:text-primary">
              <i className="ri-key-2-line text-gray-400" aria-hidden /> Ganti password
            </Link>
            <form action={aksiKeluar}>
              <button role="menuitem" className="flex min-h-10 w-full items-center gap-3 rounded-button px-3 text-sm text-gray-700 transition-colors hover:bg-gray-100 hover:text-ktu-red">
                <i className="ri-logout-box-r-line text-gray-400" aria-hidden /> Keluar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
