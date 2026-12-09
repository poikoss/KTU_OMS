"use client";
// Komponen grafik KTU-OMS. HANYA dipakai di Dashboard Laporan (/laporan) — halaman lain tidak boleh memakai grafik
// (diperiksa tests/unit/grafik-hanya-laporan.test.ts). Tanpa pustaka luar: SVG/HTML ringan.
// Spesifikasi: garis 2px, batang ≤ 24px dengan ujung data membulat 4px & pangkal rata, celah 2px antar-batang,
// grid tipis 1px, legenda untuk ≥ 2 seri, tooltip saat hover/fokus (bukan satu-satunya jalan: tabel data selalu ada).
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { formatNilai, type Format } from "@/lib/format-grafik";

/** Palet kategorikal (urutan tetap, divalidasi: CVD ΔE ≥ 11.8, normal ≥ 23.8 pada permukaan putih). */
export const WARNA_SERI = ["#257de0", "#f47230", "#00b894", "#f2a600"] as const;
const GRID = "#eaecef";
const SUMBU = "#b5bac2";

export interface Seri { kunci: string; label: string }
export interface Titik { label: string; labelPanjang: string; nilai: Record<string, number | null> }

/** Langkah sumbu yang "bulat" (1, 2, 2,5, 5 × 10ⁿ) dengan ±4 garis bantu. */
function skala(maks: number) {
  if (maks <= 0) return { atas: 4, langkah: 1 };
  const kasar = maks / 4;
  const p = 10 ** Math.floor(Math.log10(kasar));
  const langkah = ([1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= kasar) ?? 10 * p);
  const bulat = langkah < 1 ? 1 : langkah;
  return { atas: Math.ceil(maks / bulat) * bulat, langkah: bulat };
}

function useLebar(awal = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [lebar, setLebar] = useState(awal);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLebar(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, lebar };
}

function Legenda({ seri, bentuk }: { seri: Seri[]; bentuk: "garis" | "kotak" }) {
  if (seri.length < 2) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
      {seri.map((s, i) => (
        <li key={s.kunci} className="flex items-center gap-1.5">
          {bentuk === "garis"
            ? <span className="h-0.5 w-4 rounded-full" style={{ background: WARNA_SERI[i] }} aria-hidden />
            : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: WARNA_SERI[i] }} aria-hidden />}
          {s.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, lebar, judul, baris }: { x: number; lebar: number; judul: string; baris: { label: string; nilai: string; warna?: string }[] }) {
  const w = 200;
  const kiri = Math.min(Math.max(0, x - w / 2), lebar - w);
  return (
    <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ left: kiri, width: w }}>
      <p className="mb-1 font-medium text-gray-500">{judul}</p>
      {baris.map((b) => (
        <p key={b.label} className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1.5 text-gray-600">{b.warna && <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: b.warna }} aria-hidden />}<span className="truncate">{b.label}</span></span>
          <span className="angka font-semibold text-primary">{b.nilai}</span>
        </p>
      ))}
    </div>
  );
}

/** Tabel data di balik setiap grafik: nilai tetap terbaca tanpa hover, oleh pembaca layar, dan saat dicetak. */
export function TabelData({ judul, kolom, baris }: { judul: string; kolom: string[]; baris: ReactNode[][] }) {
  return (
    <details className="group mt-4 border-t border-gray-100 pt-3">
      <summary className="cursor-pointer text-xs font-medium text-gray-500 hover:text-primary">Lihat tabel data</summary>
      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{judul}</caption>
          <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500">{kolom.map((k, i) => <th key={k} scope="col" className={i ? "py-2 pl-3 text-right font-medium" : "py-2 font-medium"}>{k}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100">
            {baris.map((b, i) => <tr key={i}>{b.map((c, j) => <td key={j} className={j ? "angka py-1.5 pl-3 text-right tabular-nums" : "py-1.5 text-gray-700"}>{c}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </details>
  );
}

interface PropsDeret { titik: Titik[]; seri: Seri[]; format: Format; judul: string; tinggi?: number }

/** Kerangka bersama grafik garis & kolom: sumbu Y bulat, grid tipis, label X dijarangkan, tooltip & keyboard. */
function KanvasDeret({ titik, seri, format, judul, tinggi = 240, jenis }: PropsDeret & { jenis: "garis" | "kolom" }) {
  const { ref, lebar } = useLebar();
  const [aktif, setAktif] = useState<number | null>(null);
  const id = useId();
  const nilaiSemua = titik.flatMap((t) => seri.map((s) => t.nilai[s.kunci] ?? 0));
  const { atas, langkah } = skala(Math.max(0, ...nilaiSemua));
  const tik = Array.from({ length: Math.round(atas / langkah) + 1 }, (_, i) => i * langkah);
  const labelY = tik.map((v) => formatNilai(v, format, true));
  const kiri = Math.min(96, 10 + Math.max(...labelY.map((l) => l.length)) * 6.5);
  const m = { atas: 8, kanan: 12, bawah: 26, kiri };
  const w = lebar - m.kiri - m.kanan, h = tinggi - m.atas - m.bawah;
  const pita = titik.length ? w / titik.length : w;
  const xTengah = (i: number) => m.kiri + pita * (i + 0.5);
  const y = (v: number) => m.atas + h - (v / atas) * h;
  // Jarangkan label X agar tidak bertumpuk (perkiraan lebar label ~ 6,5 px/karakter + jarak).
  const lebarLabel = Math.max(...titik.map((t) => t.label.length)) * 6.5 + 12;
  const setiap = Math.max(1, Math.ceil(lebarLabel / pita));

  const tombol = (e: KeyboardEvent) => {
    if (!titik.length) return;
    if (e.key === "ArrowRight") { e.preventDefault(); setAktif((a) => Math.min(titik.length - 1, (a ?? -1) + 1)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setAktif((a) => Math.max(0, (a ?? titik.length) - 1)); }
    if (e.key === "Escape") setAktif(null);
  };
  const gerak = (clientX: number, el: SVGSVGElement) => {
    const x = clientX - el.getBoundingClientRect().left - m.kiri;
    const i = Math.floor(x / pita);
    setAktif(i >= 0 && i < titik.length ? i : null);
  };

  const lebarBatang = Math.min(24, Math.max(3, (pita * 0.7 - (seri.length - 1) * 2) / seri.length));
  const grupLebar = lebarBatang * seri.length + (seri.length - 1) * 2;

  return (
    <div>
      <Legenda seri={seri} bentuk={jenis === "garis" ? "garis" : "kotak"} />
      <div ref={ref} className="relative">
        <svg width={lebar} height={tinggi} role="img" aria-labelledby={`${id}-j`} tabIndex={0} onKeyDown={tombol} onBlur={() => setAktif(null)}
          onPointerMove={(e) => gerak(e.clientX, e.currentTarget)} onPointerLeave={() => setAktif(null)}
          className="block touch-pan-y rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ktu-red">
          <title id={`${id}-j`}>{`${judul}. Gunakan panah kiri/kanan untuk membaca nilai; tabel data tersedia di bawah grafik.`}</title>
          {tik.map((v, i) => (
            <g key={v}>
              <line x1={m.kiri} x2={lebar - m.kanan} y1={y(v)} y2={y(v)} stroke={i === 0 ? SUMBU : GRID} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={m.kiri - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-gray-500 text-[11px] tabular-nums">{labelY[i]}</text>
            </g>
          ))}
          {titik.map((t, i) => (i % setiap === 0 || i === titik.length - 1) && (i === titik.length - 1 ? true : titik.length - 1 - i >= setiap) && (
            <text key={t.label + i} x={xTengah(i)} y={tinggi - 8} textAnchor="middle" className="fill-gray-500 text-[11px]">{t.label}</text>
          ))}
          {aktif !== null && <rect x={m.kiri + pita * aktif} y={m.atas} width={pita} height={h} fill="#f4f5f7" />}
          {jenis === "kolom" && titik.map((t, i) => seri.map((s, j) => {
            const v = t.nilai[s.kunci] ?? 0;
            if (v <= 0) return null;
            const x = xTengah(i) - grupLebar / 2 + j * (lebarBatang + 2);
            const top = y(v), tg = m.atas + h - top;
            const r = Math.min(4, lebarBatang / 2, tg);
            // Ujung data membulat 4px, pangkal di garis dasar rata.
            const d = `M${x},${m.atas + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + lebarBatang - r} Q${x + lebarBatang},${top} ${x + lebarBatang},${top + r} V${m.atas + h} Z`;
            return <path key={s.kunci + i} d={d} fill={WARNA_SERI[j]} opacity={aktif === null || aktif === i ? 1 : 0.55} />;
          }))}
          {jenis === "garis" && seri.map((s, j) => {
            const pts = titik.map((t, i) => [xTengah(i), y(t.nilai[s.kunci] ?? 0)] as const);
            return (
              <g key={s.kunci}>
                <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={WARNA_SERI[j]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {pts.length > 0 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={4} fill={WARNA_SERI[j]} stroke="#fff" strokeWidth={2} />}
                {aktif !== null && pts[aktif] && <circle cx={pts[aktif][0]} cy={pts[aktif][1]} r={4} fill={WARNA_SERI[j]} stroke="#fff" strokeWidth={2} />}
              </g>
            );
          })}
          {jenis === "garis" && aktif !== null && <line x1={xTengah(aktif)} x2={xTengah(aktif)} y1={m.atas} y2={m.atas + h} stroke={SUMBU} strokeWidth={1} />}
        </svg>
        {aktif !== null && titik[aktif] && (
          <Tooltip x={xTengah(aktif)} lebar={lebar} judul={titik[aktif].labelPanjang}
            baris={seri.map((s, j) => ({ label: s.label, nilai: formatNilai(titik[aktif].nilai[s.kunci], format), warna: seri.length > 1 ? WARNA_SERI[j] : undefined }))} />
        )}
      </div>
      <TabelData judul={judul} kolom={["Periode", ...seri.map((s) => s.label)]}
        baris={titik.map((t) => [t.labelPanjang, ...seri.map((s) => formatNilai(t.nilai[s.kunci], format))])} />
    </div>
  );
}

/** Grafik garis: tren waktu. */
export function GrafikGaris(p: PropsDeret) { return <KanvasDeret {...p} jenis="garis" />; }
/** Grafik kolom (1–3 seri berkelompok): volume per periode. */
export function GrafikKolom(p: PropsDeret) { return <KanvasDeret {...p} jenis="kolom" />; }

export interface BarisBatang { label: string; nilai: Record<string, number>; keterangan?: string }

/**
 * Batang horizontal: perbandingan antar-kategori. Satu seri, atau beberapa seri ditumpuk (komposisi; celah 2px).
 * Label nilai di ujung batang (total). Rincian per seri ada di tooltip & tabel data.
 */
export function GrafikBatang({ baris, seri, format, judul, kolomLabel = "Kategori" }: { baris: BarisBatang[]; seri: Seri[]; format: Format; judul: string; kolomLabel?: string }) {
  const [aktif, setAktif] = useState<number | null>(null);
  const total = (b: BarisBatang) => seri.reduce((a, s) => a + (b.nilai[s.kunci] ?? 0), 0);
  const maks = Math.max(1, ...baris.map(total));
  return (
    <div>
      <Legenda seri={seri} bentuk="kotak" />
      <ul className="space-y-2.5" aria-label={judul}>
        {baris.map((b, i) => {
          const t = total(b);
          const rinci = seri.map((s) => `${s.label}: ${formatNilai(b.nilai[s.kunci] ?? 0, format)}`).join(", ");
          return (
            <li key={b.label} tabIndex={0} onPointerEnter={() => setAktif(i)} onPointerLeave={() => setAktif(null)} onFocus={() => setAktif(i)} onBlur={() => setAktif(null)}
              aria-label={`${b.label}: ${seri.length > 1 ? `total ${formatNilai(t, format)} (${rinci})` : formatNilai(t, format)}${b.keterangan ? `. ${b.keterangan}` : ""}`}
              className="relative grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ktu-red sm:grid-cols-[minmax(0,12rem)_1fr]">
              <span className="truncate text-sm text-gray-600" title={b.label}>{b.label}</span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex h-4 min-w-0 gap-[2px]" style={{ width: `${(t / maks) * 85}%` }}>
                  {seri.map((s, j) => {
                    const v = b.nilai[s.kunci] ?? 0;
                    if (v <= 0) return null;
                    const akhir = seri.slice(j + 1).every((x) => (b.nilai[x.kunci] ?? 0) <= 0);
                    return <span key={s.kunci} className={akhir ? "h-full rounded-r" : "h-full"} style={{ flexGrow: v, flexBasis: 0, background: WARNA_SERI[j], opacity: aktif === null || aktif === i ? 1 : 0.55 }} />;
                  })}
                </span>
                <span className="angka shrink-0 text-sm font-semibold text-primary">{formatNilai(t, format)}</span>
              </span>
              {aktif === i && (seri.length > 1 || b.keterangan) && (
                <div role="status" className="pointer-events-none absolute -top-2 right-0 z-10 -translate-y-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg">
                  <p className="mb-1 font-medium text-gray-500">{b.label}</p>
                  {seri.length > 1 && seri.map((s, j) => (
                    <p key={s.kunci} className="flex items-center justify-between gap-4"><span className="flex items-center gap-1.5 text-gray-600"><span className="h-0.5 w-3 rounded-full" style={{ background: WARNA_SERI[j] }} aria-hidden />{s.label}</span><span className="angka font-semibold text-primary">{formatNilai(b.nilai[s.kunci] ?? 0, format)}</span></p>
                  ))}
                  {b.keterangan && <p className="text-gray-600">{b.keterangan}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <TabelData judul={judul} kolom={[kolomLabel, ...(seri.length > 1 ? [...seri.map((s) => s.label), "Total"] : [seri[0]?.label ?? "Nilai"]), ...(baris.some((b) => b.keterangan) ? ["Keterangan"] : [])]}
        baris={baris.map((b) => [b.label, ...(seri.length > 1 ? [...seri.map((s) => formatNilai(b.nilai[s.kunci] ?? 0, format)), formatNilai(total(b), format)] : [formatNilai(total(b), format)]),
          ...(baris.some((x) => x.keterangan) ? [b.keterangan ?? "—"] : [])])} />
    </div>
  );
}
