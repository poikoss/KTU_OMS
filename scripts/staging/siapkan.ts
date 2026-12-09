// npm run staging:siapkan [-- --berkas <path>] [--tanpa-seed]
// Menyiapkan database staging (Supabase) secara berulang & aman:
//   1) sebagai 'postgres' (STAGING_ADMIN_URL): membuat/memperbarui peran ktu_owner & ktu_app
//      (NOSUPERUSER, NOBYPASSRLS, tanpa CREATEDB/CREATEROLE) dan hak dasar skema public;
//   2) sebagai ktu_owner: menjalankan migrasi db/migrations (sama persis dengan lokal);
//   3) mengisi DATA SINTETIS (scripts/seed.ts) — dilewati bila sudah ada pengguna. Tidak ada data KTU/IKN asli.
// Tidak pernah mencetak password/URL. Menolak bila target menunjuk ke klaster pengembangan lokal.
import { Client } from "pg";
import { argBerkas, bacaEnvStaging, koneksi, koneksiAdmin, perlu } from "./umum";
import { migrate } from "../migrate";
import { seed } from "../seed";

async function main() {
  const env = bacaEnvStaging(argBerkas());
  const tanpaSeed = process.argv.includes("--tanpa-seed");

  const admin = new Client(koneksiAdmin(env));
  await admin.connect();
  try {
    const db = (await admin.query("SELECT current_database() d")).rows[0].d as string;
    for (const [peran, kunci] of [["ktu_owner", "KTU_OWNER_PASSWORD"], ["ktu_app", "KTU_APP_PASSWORD"]] as const) {
      const ada = (await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [peran])).rowCount;
      // format(%L) di server: password tidak disusun sebagai string di sisi klien dan tidak pernah dicetak.
      const sql = (await admin.query(
        `SELECT format('%s ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION PASSWORD %L', $1::text, $2::text, $3::text) s`,
        [ada ? "ALTER" : "CREATE", peran, perlu(env, kunci)])).rows[0].s;
      await admin.query(sql);
      console.log(`  peran ${peran}: ${ada ? "diperbarui" : "dibuat"}`);
    }
    await admin.query(`GRANT CONNECT ON DATABASE ${JSON.stringify(db)} TO ktu_owner, ktu_app`);
    await admin.query("GRANT USAGE, CREATE ON SCHEMA public TO ktu_owner");
    await admin.query("GRANT USAGE ON SCHEMA public TO ktu_app");
    const r = (await admin.query(
      "SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname IN ('ktu_owner','ktu_app')")).rows;
    if (r.some((x) => x.rolsuper || x.rolbypassrls || x.rolcreaterole || x.rolcreatedb)) throw new Error("Peran aplikasi punya atribut istimewa — dihentikan.");
  } finally {
    await admin.end();
  }

  await migrate(koneksi(env, "ktu_owner"));

  if (tanpaSeed) { console.log("  seed dilewati (--tanpa-seed)"); return; }
  // Kunci MFA STAGING (bukan kunci lokal) dipakai untuk mengenkripsi secret MFA akun demo.
  process.env.MFA_ENC_KEY = perlu(env, "MFA_ENC_KEY");
  process.env.KTU_LINGKUNGAN = "staging";
  const diisi = await seed(koneksi(env, "ktu_owner"), perlu(env, "DEMO_PASSWORD"));
  console.log(diisi ? "  data sintetis diisi" : "  data sintetis dilewati (database sudah berisi pengguna)");
}

main().then(() => console.log("Selesai. Lanjutkan: npm run staging:verifikasi")).catch((e) => {
  console.error(`GAGAL: ${(e as Error).message}`);
  process.exit(1);
});
