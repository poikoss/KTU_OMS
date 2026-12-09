"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

const TAB = [
  { href: "/data-induk/barang", label: "Barang", ikon: "ri-barcode-box-line" },
  { href: "/data-induk/site", label: "Site", ikon: "ri-map-pin-2-line" },
  { href: "/data-induk/gudang", label: "Gudang", ikon: "ri-store-3-line" },
  { href: "/data-induk/satuan", label: "Satuan", ikon: "ri-ruler-line" },
  { href: "/data-induk/kategori", label: "Kategori", ikon: "ri-price-tag-line" },
];

/** Chip tab Noisecore (px-4 py-2 rounded-full, aktif bg-primary). */
export function TabDataInduk() {
  const p = usePathname();
  return (
    <nav aria-label="Bagian data induk" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {TAB.map((t) => {
        const on = p === t.href || p.startsWith(t.href + "/");
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={cx("inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors", on ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>
            <i className={t.ikon} aria-hidden />{t.label}
          </Link>
        );
      })}
    </nav>
  );
}
