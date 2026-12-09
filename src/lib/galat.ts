/** Kesalahan yang pesannya aman ditampilkan ke pengguna (bahasa sehari-hari). */
export class Salah extends Error {
  constructor(pesan: string) { super(pesan); this.name = "Salah"; }
}
/** Akses ditolak oleh pemeriksaan izin di server. */
export class AksesDitolak extends Error {
  constructor(pesan = "Anda tidak punya izin untuk tindakan ini.", public konteks?: string) {
    super(pesan); this.name = "AksesDitolak";
  }
}
export function pesanUntukPengguna(e: unknown): string {
  if (e instanceof Salah || e instanceof AksesDitolak) return e.message;
  const pg = e as { code?: string; message?: string };
  if (pg?.code === "23505") return "Data yang sama sudah ada. Periksa kembali nomor atau kode yang diisi.";
  if (pg?.code === "42501") return "Tindakan ini tidak diizinkan oleh sistem.";
  if (pg?.code === "23514") return "Isian tidak memenuhi aturan. Periksa kembali angka dan pilihan Anda.";
  console.error(e);
  return "Terjadi kesalahan di sistem. Coba lagi, atau hubungi Admin bila terus terjadi.";
}
