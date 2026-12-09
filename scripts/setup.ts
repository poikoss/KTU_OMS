// npm run setup — menyiapkan lingkungan pengembangan lokal:
// 1) membuat .env.local berisi rahasia acak (bila belum ada),
// 2) menyiapkan PostgreSQL lokal di .data/pg,
// 3) membuat akun database ktu_owner & ktu_app serta database ktu_oms,
// 4) menjalankan migration dan mengisi DATA SINTETIS.
// Aman dijalankan ulang. Pakai "npm run setup -- --reset" untuk mengosongkan database.
import { existsSync, writeFileSync, chmodSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { ENV_FILE, ROOT, dbUrl, loadEnv } from "./env";

const reset = process.argv.includes("--reset");
const rnd = (n = 24) => randomBytes(n).toString("base64url");

async function main() {
  if (!existsSync(ENV_FILE)) {
    writeFileSync(ENV_FILE, [
      "# Dibuat otomatis oleh npm run setup. JANGAN di-commit. Hanya untuk lingkungan lokal.",
      "PG_PORT=54329",
      `PG_SUPERUSER_PASSWORD=${rnd()}`,
      `KTU_OWNER_PASSWORD=${rnd()}`,
      `KTU_APP_PASSWORD=${rnd()}`,
      "PG_DATABASE=ktu_oms",
      "",
      "# Kunci enkripsi secret MFA (32 byte, base64).",
      `MFA_ENC_KEY=${randomBytes(32).toString("base64")}`,
      "",
      "# Password akun demo (data sintetis). Ditampilkan di akhir setup.",
      `DEMO_PASSWORD=${rnd(9)}`,
      "",
    ].join("\n"));
    chmodSync(ENV_FILE, 0o600);
    console.log("• .env.local dibuat (izin 600)");
  }
  loadEnv();
  const { localPg } = await import("./pg-local");
  const pg = localPg();
  const dataDir = path.join(ROOT, ".data", "pg");
  if (!existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log("• Menyiapkan PostgreSQL lokal…");
    await pg.initialise();
  }
  await pg.start();
  try {
    const su = pg.getPgClient();
    await su.connect();
    const q = (s: string) => su.query(s);
    const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
    for (const [role, pw] of [["ktu_owner", process.env.KTU_OWNER_PASSWORD!], ["ktu_app", process.env.KTU_APP_PASSWORD!]]) {
      const exists = (await su.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role])).rowCount;
      await q(`${exists ? "ALTER" : "CREATE"} ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ${lit(pw)}`);
    }
    for (const db of [process.env.PG_DATABASE ?? "ktu_oms", "ktu_oms_test"]) {
      const exists = (await su.query("SELECT 1 FROM pg_database WHERE datname=$1", [db])).rowCount;
      if (exists && (reset || db.endsWith("_test"))) {
        await su.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1", [db]);
        await q(`DROP DATABASE ${db}`);
      }
      if (!exists || reset || db.endsWith("_test")) {
        await q(`CREATE DATABASE ${db} OWNER ktu_owner`);
        await q(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`);
        await q(`GRANT CONNECT ON DATABASE ${db} TO ktu_app`);
        console.log(`• Database ${db} dibuat`);
      }
    }
    await su.end();

    const { migrate } = await import("./migrate");
    for (const db of [process.env.PG_DATABASE ?? "ktu_oms", "ktu_oms_test"]) {
      console.log(`• Migration ${db}`);
      await migrate(db);
    }
    const { seed } = await import("./seed");
    const seeded = await seed(dbUrl("owner"));
    console.log(seeded ? "• Data sintetis diisi" : "• Data sudah ada, seed dilewati");
  } finally {
    await pg.stop();
  }
  console.log(`
Selesai. Jalankan:
  npm run db     (terminal 1: database lokal)
  npm run dev    (terminal 2: aplikasi di http://localhost:3000)

Akun demo (DATA SINTETIS) — password: ${process.env.DEMO_PASSWORD}
  admin.demo       ADMIN      (wajib MFA; kode: npm run demo:kode -- admin.demo)
  manajemen.demo   MANAJEMEN  (wajib MFA; kode: npm run demo:kode -- manajemen.demo)
  gudang.demo      KARYAWAN · Logistik Gudang (Gudang Pusat)
  site.demo        KARYAWAN · PIC Site (Site Utara)
  beli.demo        KARYAWAN · Purchasing
  timekeeper.demo  KARYAWAN · Pengawas/Timekeeper (Site Utara)
  hr.demo          KARYAWAN · HR/Payroll
`);
}
main().catch((e) => { console.error(e); process.exit(1); });
