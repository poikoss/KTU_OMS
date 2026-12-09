// Gerbang akses lingkungan staging (HTTP Basic), lapis tambahan di depan login aplikasi.
// Dipakai src/proxy.ts. Tidak bergantung pada Node API agar aman di runtime mana pun.
//
// KTU_LINGKUNGAN=staging  → gerbang WAJIB. Bila STAGING_GERBANG_USER / STAGING_GERBANG_SHA256 belum diisi,
//                            semua permintaan ditolak (gagal-tertutup), bukan dibiarkan terbuka.
// STAGING_GERBANG_SHA256  → hash SHA-256 (hex) dari password gerbang; password aslinya tidak disimpan di env.
// Lingkungan lain (development/production) → gerbang tidak aktif.

export type HasilGerbang = { lolos: true } | { lolos: false; status: 401 | 503; pesan: string };

const sha256Hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

/** Perbandingan waktu-konstan untuk dua string hex/teks pendek. */
function sama(a: string, b: string): boolean {
  let beda = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) beda |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return beda === 0;
}

export function gerbangAktif(env: Record<string, string | undefined>): boolean {
  return env.KTU_LINGKUNGAN === "staging";
}

export async function periksaGerbang(authorization: string | null, env: Record<string, string | undefined>): Promise<HasilGerbang> {
  if (!gerbangAktif(env)) return { lolos: true };
  const user = env.STAGING_GERBANG_USER ?? "", hashBenar = (env.STAGING_GERBANG_SHA256 ?? "").toLowerCase();
  if (!user || !/^[0-9a-f]{64}$/.test(hashBenar)) {
    return { lolos: false, status: 503, pesan: "Gerbang staging belum dikonfigurasi." };
  }
  const m = authorization?.match(/^Basic\s+([A-Za-z0-9+/=]+)$/i);
  if (!m) return { lolos: false, status: 401, pesan: "Perlu autentikasi staging." };
  let teks: string;
  try { teks = new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))); } catch {
    return { lolos: false, status: 401, pesan: "Perlu autentikasi staging." };
  }
  const i = teks.indexOf(":");
  const u = i < 0 ? "" : teks.slice(0, i), p = i < 0 ? "" : teks.slice(i + 1);
  const ok = sama(await sha256Hex(u), await sha256Hex(user)) && sama(await sha256Hex(p), hashBenar);
  return ok ? { lolos: true } : { lolos: false, status: 401, pesan: "Perlu autentikasi staging." };
}
