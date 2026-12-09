import { hash, verify } from "@node-rs/argon2";
import { randomInt } from "node:crypto";

// Argon2id dengan parameter rekomendasi OWASP.
const OPSI = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string) => hash(pw, OPSI);
export async function cocokPassword(hashTersimpan: string, pw: string): Promise<boolean> {
  try { return await verify(hashTersimpan, pw); } catch { return false; }
}

/** Aturan password sederhana yang mudah dipahami pekerja lapangan. */
export function cekPasswordBaru(pw: string, loginId: string): string | null {
  if (pw.length < 8) return "Password minimal 8 karakter.";
  if (pw.length > 128) return "Password terlalu panjang.";
  if (pw.toLowerCase().includes(loginId.toLowerCase())) return "Password tidak boleh memuat ID login Anda.";
  if (/^(.)\1+$/.test(pw) || /^(12345678|password|qwertyui)/i.test(pw)) return "Password terlalu mudah ditebak.";
  return null;
}

/** Password sementara untuk reset: mudah dibacakan, tanpa huruf yang mirip (O/0, l/1). */
export function passwordSementara(): string {
  const huruf = "abcdefghjkmnpqrstuvwxyz";
  const angka = "23456789";
  const pick = (s: string, n: number) => Array.from({ length: n }, () => s[randomInt(s.length)]).join("");
  return `${pick(huruf, 4)}-${pick(angka, 4)}-${pick(huruf, 4)}`;
}
