// Menjalankan migration SQL secara berurutan sebagai pemilik skema (ktu_owner).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client, type ClientConfig } from "pg";
import { ROOT, dbUrl, loadEnv } from "./env";

/** database: nama database lokal; atau ClientConfig lengkap (mis. staging dengan TLS terverifikasi). */
export async function migrate(database?: string | ClientConfig, log = console.log) {
  const client = new Client(typeof database === "object" ? database
    : { connectionString: process.env.DATABASE_OWNER_URL && !database ? process.env.DATABASE_OWNER_URL : dbUrl("owner", database) });
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrasi (nama text PRIMARY KEY, dijalankan_pada timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query("SELECT nama FROM schema_migrasi")).rows.map((r) => r.nama));
    const dir = path.join(ROOT, "db", "migrations");
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(f)) continue;
      const sql = readFileSync(path.join(dir, f), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrasi(nama) VALUES ($1)", [f]);
        await client.query("COMMIT");
        log(`  migration ${f} ✓`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${f} gagal: ${(e as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  loadEnv();
  migrate().catch((e) => { console.error(e.message); process.exit(1); });
}
