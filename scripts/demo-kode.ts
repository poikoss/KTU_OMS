// HANYA untuk lingkungan lokal dengan data sintetis: menampilkan kode MFA saat ini
// untuk akun demo, agar penguji tidak perlu aplikasi authenticator.
// Ditolak bila NODE_ENV=production atau akun bukan akun demo.
import { Client } from "pg";
import { TOTP, Secret } from "otpauth";
import { dbUrl, loadEnv } from "./env";
import { dekripsi } from "../src/lib/kripto";

async function main() {
  loadEnv();
  if (process.env.NODE_ENV === "production") throw new Error("Tidak tersedia di production.");
  const login = process.argv[2];
  if (!login || !login.endsWith(".demo")) throw new Error("Pakai: npm run demo:kode -- admin.demo");
  const db = new Client({ connectionString: dbUrl("owner") });
  await db.connect();
  const r = await db.query("SELECT mfa_secret_enc FROM pengguna WHERE login_id = $1", [login]);
  await db.end();
  if (!r.rows[0]?.mfa_secret_enc) throw new Error("Akun ini belum mengaktifkan MFA.");
  const t = new TOTP({ secret: Secret.fromBase32(dekripsi(r.rows[0].mfa_secret_enc)), digits: 6, period: 30 });
  const sisa = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log(`Kode MFA ${login}: ${t.generate()}  (berlaku ±${sisa} detik lagi)`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
