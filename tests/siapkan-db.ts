// Membuat ulang database uji ktu_oms_test, menjalankan migration, dan mengisi data sintetis.
// Butuh PostgreSQL lokal sedang berjalan (npm run db).
import { Client } from "pg";
import { loadEnv, dbUrl } from "../scripts/env";

export default async function siapkanDb() {
  loadEnv();
  const su = new Client({ host: "127.0.0.1", port: Number(process.env.PG_PORT), user: "postgres", password: process.env.PG_SUPERUSER_PASSWORD, database: "postgres" });
  try { await su.connect(); } catch {
    throw new Error("PostgreSQL lokal belum berjalan. Jalankan `npm run db` di terminal lain dulu.");
  }
  await su.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ktu_oms_test' AND pid <> pg_backend_pid()");
  await su.query("DROP DATABASE IF EXISTS ktu_oms_test");
  await su.query("CREATE DATABASE ktu_oms_test OWNER ktu_owner");
  await su.query("REVOKE ALL ON DATABASE ktu_oms_test FROM PUBLIC");
  await su.query("GRANT CONNECT ON DATABASE ktu_oms_test TO ktu_app");
  await su.end();
  const { migrate } = await import("../scripts/migrate");
  await migrate("ktu_oms_test", () => {});
  const { seed } = await import("../scripts/seed");
  await seed(dbUrl("owner", "ktu_oms_test"), "uji-password-sintetis-123");
}
