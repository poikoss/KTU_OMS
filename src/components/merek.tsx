import Image from "next/image";

/**
 * Logo resmi KTU, ditampilkan apa adanya (file master, tanpa diubah warna/bentuk).
 * Karena logo berwarna hitam-merah, di atas latar gelap logo diletakkan di atas
 * pelat terang agar tetap terbaca tanpa mengubah logonya.
 */
export function Logo({ lebar = 120, pelat = false, className = "" }: { lebar?: number; pelat?: boolean; className?: string }) {
  const tinggi = Math.round((lebar * 463) / 907);
  const img = (
    <Image src="/brand/ktu-logo.png" alt="Logo PT Karya Terang Utama" width={lebar} height={tinggi} unoptimized priority className="block h-auto select-none" draggable={false} />
  );
  if (!pelat) return <span className={className}>{img}</span>;
  return <span className={`inline-flex items-center rounded-xl bg-white px-3 py-2 shadow-sm ring-1 ring-black/5 ${className}`}>{img}</span>;
}

/** Ornamen geometris (lingkaran + belah ketupat), diadaptasi dari logo Noisecore. */
export function Ornamen({ className = "", warna = "currentColor" }: { className?: string; warna?: string }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden className={className} fill="none" stroke={warna}>
      <g className="origin-center animate-putar-lambat">
        <circle cx="100" cy="100" r="92" strokeWidth="1" strokeDasharray="2 6" />
      </g>
      <circle cx="100" cy="100" r="70" strokeWidth="1.5" />
      <circle cx="100" cy="100" r="46" strokeWidth="1" opacity="0.6" />
      <rect x="62" y="62" width="76" height="76" strokeWidth="1.5" transform="rotate(45 100 100)" opacity="0.7" />
      <rect x="62" y="62" width="76" height="76" strokeWidth="1" transform="rotate(-45 100 100)" opacity="0.35" />
    </svg>
  );
}

export function Gelombang({ className = "" }: { className?: string }) {
  return (
    <span className={`gelombang ${className}`} aria-hidden>
      <span /><span /><span /><span /><span /><span /><span />
    </span>
  );
}
