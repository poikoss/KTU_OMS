// npm run staging:rahasia [-- --berkas <path>]            membuat berkas env staging baru
// npm run staging:rahasia -- --rotasi [--berkas <path>]   merotasi rahasia acak di berkas yang sudah ada
//
// Berkas bawaan: .env.staging.local (chmod 600, di-.gitignore). Tidak pernah mencetak nilai rahasia — hanya nama.
// - Mode buat: tidak pernah menimpa berkas yang sudah ada.
// - Mode --rotasi: HANYA mengganti nilai rahasia acak (VAR_ACAK di bawah); semua baris lain (koneksi Supabase,
//   port, nama database, KTU_LINGKUNGAN, STAGING_GERBANG_USER, komentar) dipertahankan apa adanya.
//   Ditulis atomik (berkas sementara → rename) dengan izin 600. Password database Supabase (di STAGING_ADMIN_URL)
//   TIDAK dirotasi di sini — reset lewat dashboard Supabase.
//   Peringatan: merotasi MFA_ENC_KEY setelah seed membuat secret MFA lama tidak terbaca; merotasi
//   KTU_*_PASSWORD setelah peran dibuat mengharuskan `staging:siapkan` dijalankan ulang (ALTER ROLE ... PASSWORD).
// Nilai dari Supabase (URL admin, host pooler, CA) DIISI SENDIRI oleh pemilik proyek di berkas ini; jangan ditempel ke chat.
import { existsSync, writeFileSync, chmodSync, readFileSync, renameSync, statSync, openSync, closeSync, writeSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { argBerkas } from "./umum";

const acak = (n = 24) => randomBytes(n).toString("base64url");

export const VAR_ACAK = ["KTU_OWNER_PASSWORD", "KTU_APP_PASSWORD", "MFA_ENC_KEY", "DEMO_PASSWORD",
  "STAGING_GERBANG_PASSWORD", "STAGING_GERBANG_SHA256"] as const;

function nilaiBaru(): Record<(typeof VAR_ACAK)[number], string> {
  const gerbangPw = acak(18);
  return {
    KTU_OWNER_PASSWORD: acak(),
    KTU_APP_PASSWORD: acak(),
    MFA_ENC_KEY: randomBytes(32).toString("base64"),
    DEMO_PASSWORD: acak(12),
    STAGING_GERBANG_PASSWORD: gerbangPw,
    STAGING_GERBANG_SHA256: createHash("sha256").update(gerbangPw).digest("hex"),
  };
}

/** Mengganti nilai VAR_ACAK di isi berkas; baris lain tidak disentuh. Melempar galat bila ada variabel yang hilang/ganda. */
export function rotasiIsi(isi: string, baru = nilaiBaru()): string {
  let out = isi;
  for (const k of VAR_ACAK) {
    const re = new RegExp(`^${k}=.*$`, "gm");
    const n = (isi.match(re) ?? []).length;
    if (n !== 1) throw new Error(`${k} harus muncul tepat satu kali di berkas (ditemukan ${n}). Rotasi dibatalkan, berkas tidak diubah.`);
    out = out.replace(re, () => `${k}=${baru[k]}`);
  }
  return out;
}

function templat(): string {
  const v = nilaiBaru();
  return `# KTU-OMS — env STAGING. RAHASIA: jangan di-commit, jangan ditempel ke chat/tiket.
# Dibuat oleh scripts/staging/rahasia.ts pada ${new Date().toISOString()}
KTU_LINGKUNGAN=staging

# --- Diisi pemilik proyek dari dashboard Supabase (Project Settings → Database) ---
# Koneksi peran 'postgres' (hanya untuk staging:siapkan; tidak dipakai aplikasi).
STAGING_ADMIN_URL=
# Host Supavisor (mis. aws-0-<region>.pooler.supabase.com) dan sufiks pengguna ".<project-ref>".
STAGING_DB_HOST=
STAGING_DB_USER_SUFFIX=
STAGING_DB_PORT_SESI=5432
STAGING_DB_PORT_TRANSAKSI=6543
STAGING_DB_NAME=postgres
# Path ke sertifikat CA Supabase (unduh dari dashboard), simpan DI LUAR repositori.
STAGING_DB_SSL_CA_FILE=

# --- Dibuat otomatis (acak). Salin ke Vercel Environment Variables (scope: Production=staging) ---
KTU_OWNER_PASSWORD=${v.KTU_OWNER_PASSWORD}
KTU_APP_PASSWORD=${v.KTU_APP_PASSWORD}
MFA_ENC_KEY=${v.MFA_ENC_KEY}
DEMO_PASSWORD=${v.DEMO_PASSWORD}
STAGING_GERBANG_USER=ktu-staging
STAGING_GERBANG_PASSWORD=${v.STAGING_GERBANG_PASSWORD}
STAGING_GERBANG_SHA256=${v.STAGING_GERBANG_SHA256}
`;
}

/** Tulis atomik dengan izin 600: berkas sementara di folder yang sama, lalu rename. */
function tulisAtomik(berkas: string, isi: string) {
  const tmp = path.join(path.dirname(berkas), `.${path.basename(berkas)}.${process.pid}.tmp`);
  const fd = openSync(tmp, "wx", 0o600);
  try { writeSync(fd, isi); } finally { closeSync(fd); }
  chmodSync(tmp, 0o600);
  renameSync(tmp, berkas);
}

function main() {
  const berkas = argBerkas();
  if (process.argv.includes("--rotasi")) {
    if (!existsSync(berkas)) throw new Error(`Berkas tidak ada: ${berkas}. Pakai mode buat (tanpa --rotasi).`);
    if ((statSync(berkas).mode & 0o077) !== 0) throw new Error(`Hak akses ${berkas} terlalu longgar. Jalankan: chmod 600 "${berkas}"`);
    const lama = readFileSync(berkas, "utf8");
    const baru = rotasiIsi(lama);
    tulisAtomik(berkas, baru);
    const s = (t: string) => t.split("\n").filter((l) => !VAR_ACAK.some((k) => l.startsWith(`${k}=`)));
    const utuh = JSON.stringify(s(lama)) === JSON.stringify(s(readFileSync(berkas, "utf8")));
    console.log(`Dirotasi: ${VAR_ACAK.join(", ")}`);
    console.log(`Baris lain (koneksi Supabase, port, database, KTU_LINGKUNGAN, STAGING_GERBANG_USER): ${utuh ? "tidak berubah" : "BERUBAH — periksa berkas"}`);
    console.log(`Izin berkas: ${(statSync(berkas).mode & 0o777).toString(8)}`);
    if (!utuh) process.exit(1);
    return;
  }
  if (existsSync(berkas)) {
    console.error(`Berkas sudah ada, tidak ditimpa: ${berkas}. Untuk merotasi rahasia: npm run staging:rahasia -- --rotasi`);
    process.exit(1);
  }
  writeFileSync(berkas, templat(), { mode: 0o600, flag: "wx" });
  chmodSync(berkas, 0o600);
  console.log(`Dibuat: ${berkas} (chmod 600)`);
  console.log("Variabel acak: KTU_OWNER_PASSWORD, KTU_APP_PASSWORD, MFA_ENC_KEY, DEMO_PASSWORD, STAGING_GERBANG_USER/PASSWORD/SHA256");
  console.log("Isi sendiri: STAGING_ADMIN_URL, STAGING_DB_HOST, STAGING_DB_USER_SUFFIX, STAGING_DB_SSL_CA_FILE");
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(`GAGAL: ${(e as Error).message}`); process.exit(1); }
}
