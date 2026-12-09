/** Paginasi daftar dokumen. Opsional: pemanggil tanpa `halaman` (mis. pemilih di formulir) tetap memakai batas lamanya. */
export const PER_DAFTAR = 50;

/** Nomor halaman dari query string; selalu bilangan bulat 1..10000 (aman disisipkan ke SQL). */
export function nomorHal(v: string | undefined): number {
  const n = Number.parseInt(v ?? "1", 10);
  return Number.isFinite(n) ? Math.min(10000, Math.max(1, n)) : 1;
}

/** Klausa LIMIT/OFFSET. Tanpa halaman → batas lama tanpa offset. */
export function batasHal(halaman: number | undefined, batasLama: number): string {
  if (!halaman) return `LIMIT ${batasLama}`;
  const h = nomorHal(String(halaman));
  return `LIMIT ${PER_DAFTAR} OFFSET ${(h - 1) * PER_DAFTAR}`;
}

/** Total baris dari kolom `total_baris` (count(*) OVER ()). */
export const totalDari = (rows: { total_baris?: unknown }[]) => Number(rows[0]?.total_baris ?? 0);

/** URL halaman pertama dengan saringan yang sama (dipakai bila nomor halaman melewati data). */
export function urlHalPertama(dasar: string, sp: Record<string, string | undefined>): string {
  const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "hal" && k !== "baru" && k !== "pesan") as [string, string][]).toString();
  return q ? `${dasar}?${q}` : dasar;
}
