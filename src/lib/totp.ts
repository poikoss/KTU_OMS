import { Secret, TOTP } from "otpauth";

const buat = (secret: string, label = "") =>
  new TOTP({ issuer: "KTU OMS", label, algorithm: "SHA1", digits: 6, period: 30, secret: Secret.fromBase32(secret) });

export const secretBaru = () => new Secret({ size: 20 }).base32;
export const uriOtp = (secret: string, label: string) => buat(secret, label).toString();

/**
 * Memeriksa kode 6 digit. Mengembalikan nomor langkah waktu yang cocok
 * (untuk mencegah kode yang sama dipakai dua kali), atau null.
 */
export function cekKode(secret: string, kode: string, langkahTerakhir: number | null): number | null {
  const bersih = kode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(bersih)) return null;
  const delta = buat(secret).validate({ token: bersih, window: 1 });
  if (delta === null) return null;
  const langkah = Math.floor(Date.now() / 1000 / 30) + delta;
  if (langkahTerakhir !== null && langkah <= langkahTerakhir) return null;
  return langkah;
}
