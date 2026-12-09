// npm run staging:rahasia [-- --berkas <path>]
// Membuat berkas env staging (bawaan .env.staging.local, chmod 600, di-.gitignore) berisi rahasia acak baru.
// Tidak pernah menimpa berkas yang sudah ada. Tidak mencetak nilai rahasia — hanya nama variabel.
// Nilai dari Supabase (URL admin, host pooler, CA) DIISI SENDIRI oleh pemilik proyek di berkas ini,
// jangan ditempel ke chat.
import { existsSync, writeFileSync, chmodSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { argBerkas } from "./umum";

const berkas = argBerkas();
if (existsSync(berkas)) {
  console.error(`Berkas sudah ada, tidak ditimpa: ${berkas}`);
  process.exit(1);
}
const acak = (n = 24) => randomBytes(n).toString("base64url");
const gerbangPw = acak(18);
const isi = `# KTU-OMS — env STAGING. RAHASIA: jangan di-commit, jangan ditempel ke chat/tiket.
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
KTU_OWNER_PASSWORD=${acak()}
KTU_APP_PASSWORD=${acak()}
MFA_ENC_KEY=${randomBytes(32).toString("base64")}
DEMO_PASSWORD=${acak(12)}
STAGING_GERBANG_USER=ktu-staging
STAGING_GERBANG_PASSWORD=${gerbangPw}
STAGING_GERBANG_SHA256=${createHash("sha256").update(gerbangPw).digest("hex")}
`;
writeFileSync(berkas, isi, { mode: 0o600 });
chmodSync(berkas, 0o600);
console.log(`Dibuat: ${berkas} (chmod 600)`);
console.log("Variabel acak: KTU_OWNER_PASSWORD, KTU_APP_PASSWORD, MFA_ENC_KEY, DEMO_PASSWORD, STAGING_GERBANG_USER/PASSWORD/SHA256");
console.log("Isi sendiri: STAGING_ADMIN_URL, STAGING_DB_HOST, STAGING_DB_USER_SUFFIX, STAGING_DB_SSL_CA_FILE");
