// PostgreSQL lokal untuk pengembangan (paket embedded-postgres).
// Hanya mendengarkan 127.0.0.1. Data di .data/pg (tidak pernah di-commit).
import EmbeddedPostgres from "embedded-postgres";
import path from "node:path";
import { ROOT, need } from "./env";

export function localPg() {
  return new EmbeddedPostgres({
    databaseDir: path.join(ROOT, ".data", "pg"),
    user: "postgres",
    password: need("PG_SUPERUSER_PASSWORD"),
    port: Number(need("PG_PORT")),
    authMethod: "scram-sha-256",
    persistent: true,
    autoRehydrateSymlinks: true,
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "timezone=Asia/Jakarta"],
    onLog: () => {},
    onError: (e) => {
      const s = String(e);
      if (/ERROR|FATAL|PANIC/.test(s)) console.error(s);
    },
  });
}
