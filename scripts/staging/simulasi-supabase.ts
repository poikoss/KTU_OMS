// npx tsx scripts/staging/simulasi-supabase.ts --dir <folder data> --port <port> --berkas <env staging> [--bin <folder bin PostgreSQL>] [--stop]
//
// Klaster PostgreSQL LOKAL yang meniru susunan Supabase, untuk menguji migrasi staging tanpa infrastruktur eksternal:
// - superuser bootstrap 'supabase_admin'; peran 'postgres' BUKAN superuser (CREATEROLE, CREATEDB, BYPASSRLS) & pemilik DB 'postgres';
// - peran Data API anon / authenticated / service_role / authenticator;
// - pgcrypto di skema 'extensions';
// - hak bawaan Supabase: USAGE skema public + ALTER DEFAULT PRIVILEGES (milik postgres) ke anon/authenticated/service_role.
// Hanya mendengarkan 127.0.0.1. --bin memungkinkan versi PostgreSQL lain (mis. 17, sama dengan Supabase).
// Tidak menyentuh database pengembangan (port & folder berbeda; skrip staging juga menolak port dev).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { Client } from "pg";
import { ROOT } from "../env";
import { bacaEnvStaging } from "./umum";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg("--dir") ?? "");
const port = Number(arg("--port") ?? 0);
const berkas = path.resolve(arg("--berkas") ?? "");
const bin = path.resolve(arg("--bin") ?? path.join(ROOT, "node_modules/@embedded-postgres/darwin-arm64/native/bin"));
if (!arg("--dir") || !port || !arg("--berkas")) throw new Error("Pakai: --dir <folder> --port <port> --berkas <env staging>");
if (dir.startsWith(ROOT)) throw new Error("Folder data simulasi harus di luar repositori.");
const pgctl = (...a: string[]) => execFileSync(path.join(bin, "pg_ctl"), a, { stdio: "pipe" }).toString();

async function main() {
  if (process.argv.includes("--stop")) {
    pgctl("stop", "-D", dir, "-m", "fast");
    console.log("Simulasi dihentikan.");
    return;
  }
  if (!existsSync(berkas)) {
    execFileSync("npx", ["tsx", path.join(ROOT, "scripts/staging/rahasia.ts"), "--berkas", berkas], { stdio: "inherit", cwd: ROOT });
  }
  let isi = readFileSync(berkas, "utf8");
  const ambil = (k: string) => isi.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "";
  const atur = (k: string, v: string) => {
    isi = new RegExp(`^${k}=`, "m").test(isi) ? isi.replace(new RegExp(`^${k}=.*$`, "m"), `${k}=${v}`) : `${isi.trimEnd()}\n${k}=${v}\n`;
  };
  const suPw = ambil("SIM_SUPABASE_ADMIN_PASSWORD") || randomBytes(18).toString("base64url");
  const pgPw = ambil("SIM_POSTGRES_PASSWORD") || randomBytes(18).toString("base64url");
  atur("SIM_SUPABASE_ADMIN_PASSWORD", suPw);
  atur("SIM_POSTGRES_PASSWORD", pgPw);
  atur("STAGING_ADMIN_URL", `postgres://postgres:${encodeURIComponent(pgPw)}@127.0.0.1:${port}/postgres`);
  atur("STAGING_DB_HOST", "127.0.0.1");
  atur("STAGING_DB_PORT_SESI", String(port));
  atur("STAGING_DB_USER_SUFFIX", "");
  atur("STAGING_DB_SSL_CA_FILE", "");
  writeFileSync(berkas, isi, { mode: 0o600 });
  bacaEnvStaging(berkas); // validasi (chmod 600, KTU_LINGKUNGAN=staging)

  const baru = !existsSync(path.join(dir, "PG_VERSION"));
  if (baru) {
    mkdirSync(dir, { recursive: true });
    const pwfile = path.join(dir, "..", `.pw-${process.pid}`);
    writeFileSync(pwfile, suPw, { mode: 0o600 });
    try {
      execFileSync(path.join(bin, "initdb"), ["-D", dir, "-U", "supabase_admin", "--pwfile", pwfile, "-A", "scram-sha-256", "-E", "UTF8", "--locale=C"], { stdio: "pipe" });
    } finally { rmSync(pwfile, { force: true }); }
  }
  pgctl("start", "-D", dir, "-w", "-l", path.join(dir, "..", "sim-supabase.log"), "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=""`);
  console.log(`Simulasi Supabase berjalan di 127.0.0.1:${port} (${execFileSync(path.join(bin, "postgres"), ["--version"]).toString().trim()})`);
  const su = new Client({ host: "127.0.0.1", port, user: "supabase_admin", password: suPw, database: "postgres" });
  await su.connect();
  try {
    const q = (s: string) => su.query(s);
    if ((await su.query("SELECT 1 FROM pg_roles WHERE rolname = 'postgres'")).rowCount) return;
    await su.query(`SELECT format('CREATE ROLE postgres LOGIN CREATEROLE CREATEDB BYPASSRLS NOSUPERUSER PASSWORD %L', $1::text) s`, [pgPw])
      .then((r) => q(r.rows[0].s));
    for (const s of [
      "CREATE ROLE anon NOLOGIN NOINHERIT", "CREATE ROLE authenticated NOLOGIN NOINHERIT", "CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS",
      "CREATE ROLE authenticator LOGIN NOINHERIT", "GRANT anon, authenticated, service_role TO authenticator",
      "ALTER DATABASE postgres OWNER TO postgres",
      "CREATE SCHEMA extensions", "GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role",
      "CREATE EXTENSION pgcrypto WITH SCHEMA extensions",
      "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role",
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role",
      "ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
      "ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role",
    ]) await q(s);
    console.log("Peran & hak bawaan ala Supabase dibuat.");
  } finally { await su.end(); }
}

main().catch((e) => { console.error(`GAGAL: ${(e as Error).message}`); process.exit(1); });
