// npm run staging:siapkan -- --konfirmasi-ref <project-ref> [--berkas <path>] [--tanpa-seed] [--periksa-saja]
// Menyiapkan database staging (Supabase) secara berulang & aman:
//   1) sebagai 'postgres' (STAGING_ADMIN_URL): membuat/memperbarui peran ktu_owner & ktu_app
//      (NOSUPERUSER, NOBYPASSRLS, tanpa CREATEDB/CREATEROLE) dan hak dasar skema public;
//   2) sebagai ktu_owner: menjalankan migrasi db/migrations (sama persis dengan lokal);
//   3) mengisi DATA SINTETIS (scripts/seed.ts) — dilewati bila sudah ada pengguna. Tidak ada data KTU/IKN asli.
// Tidak pernah mencetak password/URL. Menolak bila target menunjuk ke klaster pengembangan lokal.
// Identitas target WAJIB dikonfirmasi: --konfirmasi-ref harus sama dengan project ref di berkas env
// (STAGING_DB_USER_SUFFIX=.<ref>; simulasi lokal: --konfirmasi-ref lokal). Sebelum mengubah apa pun, skrip
// menampilkan host, ref, versi PostgreSQL, dan isi skema public, lalu menolak bila ada tabel yang bukan milik KTU-OMS.
// --periksa-saja: hanya menampilkan identitas & pemeriksaan awal, tanpa perubahan apa pun.
import { Client } from "pg";
import { argBerkas, bacaEnvStaging, koneksi, koneksiAdmin, perlu } from "./umum";
import { migrate } from "../migrate";
import { seed } from "../seed";

async function main() {
  const env = bacaEnvStaging(argBerkas());
  const tanpaSeed = process.argv.includes("--tanpa-seed");
  const periksaSaja = process.argv.includes("--periksa-saja");

  // 1) Identitas target harus dikonfirmasi eksplisit.
  const i = process.argv.indexOf("--konfirmasi-ref");
  const konfirmasi = i >= 0 ? process.argv[i + 1] : undefined;
  const refBerkas = (env.STAGING_DB_USER_SUFFIX ?? "").replace(/^\./, "") || "lokal";
  if (!konfirmasi) throw new Error("Wajib --konfirmasi-ref <project-ref> (lihat URL dashboard Supabase).");
  if (konfirmasi !== refBerkas) throw new Error(`--konfirmasi-ref (${konfirmasi}) tidak sama dengan project di berkas env (${refBerkas}). Dihentikan.`);
  const host = new URL(perlu(env, "STAGING_ADMIN_URL")).hostname;
  if (refBerkas !== "lokal" && !perlu(env, "STAGING_ADMIN_URL").includes(`.${refBerkas}`) && !host.includes(refBerkas)) {
    throw new Error("STAGING_ADMIN_URL tidak menunjuk project ref yang dikonfirmasi. Dihentikan.");
  }

  const admin = new Client(koneksiAdmin(env));
  await admin.connect();
  try {
    const db = (await admin.query("SELECT current_database() d")).rows[0].d as string;
    const versi = (await admin.query("SHOW server_version")).rows[0].server_version as string;
    const tabel = (await admin.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v') ORDER BY 1`)).rows.map((r) => r.relname as string);
    const milikKtu = (await admin.query("SELECT to_regclass('public.schema_migrasi') IS NOT NULL ada")).rows[0].ada as boolean;
    const port = new URL(perlu(env, "STAGING_ADMIN_URL")).port || "5432";
    const soket = (admin as unknown as { connection: { stream: { encrypted?: boolean; authorized?: boolean } } }).connection.stream;
    const tls = soket.encrypted === true ? (soket.authorized === true ? "TERVERIFIKASI (CA cocok)" : "TERENKRIPSI TANPA VERIFIKASI") : "TIDAK (tanpa TLS)";
    const region = host.match(/(ap|us|eu|sa|ca|me|af)-[a-z]+-\d/)?.[0] ?? "-";
    console.log(`Target: host=${host} port=${port} region=${region} ref=${refBerkas} database=${db} PostgreSQL=${versi}`);
    console.log(`TLS: ${tls}`);
    if (refBerkas !== "lokal" && tls !== "TERVERIFIKASI (CA cocok)") throw new Error("Koneksi ke host staging harus TLS dengan sertifikat terverifikasi. Dihentikan.");
    console.log(`Skema public: ${tabel.length} tabel/view${milikKtu ? " (sudah berisi migrasi KTU-OMS)" : tabel.length ? " (BUKAN KTU-OMS)" : " (kosong)"}`);
    if (tabel.length && !milikKtu) throw new Error("Skema public berisi tabel yang bukan milik KTU-OMS. Dihentikan (bukan project staging yang kosong).");
    if (Number(versi.split(".")[0]) < 15) throw new Error(`PostgreSQL ${versi} terlalu lama (minimal 15).`);
    if (periksaSaja) { console.log("Periksa saja: tidak ada perubahan."); return; }
    for (const [peran, kunci] of [["ktu_owner", "KTU_OWNER_PASSWORD"], ["ktu_app", "KTU_APP_PASSWORD"]] as const) {
      const ada = (await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [peran])).rowCount;
      // format(%L) di server: password tidak disusun sebagai string di sisi klien dan tidak pernah dicetak.
      // ALTER hanya memperbarui LOGIN + password: sejak PG16 peran non-superuser tidak boleh menyebut atribut
      // REPLICATION/BYPASSRLS yang tidak ia miliki (meski bernilai NO). Atribut tetap DIPERIKSA di bawah.
      const sql = (await admin.query(ada
        ? `SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', $1::text, $2::text) s`
        : `SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION PASSWORD %L', $1::text, $2::text) s`,
        [peran, perlu(env, kunci)])).rows[0].s;
      await admin.query(sql);
      console.log(`  peran ${peran}: ${ada ? "diperbarui" : "dibuat"}`);
    }
    await admin.query(`GRANT CONNECT ON DATABASE ${JSON.stringify(db)} TO ktu_owner, ktu_app`);
    await admin.query("GRANT USAGE, CREATE ON SCHEMA public TO ktu_owner");
    await admin.query("GRANT USAGE ON SCHEMA public TO ktu_app");
    const r = (await admin.query(
      "SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname IN ('ktu_owner','ktu_app')")).rows;
    if (r.length !== 2 || r.some((x) => x.rolsuper || x.rolbypassrls || x.rolcreaterole || x.rolcreatedb || x.rolreplication)) throw new Error("Peran aplikasi punya atribut istimewa — dihentikan.");
  } finally {
    await admin.end();
  }

  if (periksaSaja) return;
  await migrate(koneksi(env, "ktu_owner"));

  if (tanpaSeed) { console.log("  seed dilewati (--tanpa-seed)"); return; }
  // Kunci MFA STAGING (bukan kunci lokal) dipakai untuk mengenkripsi secret MFA akun demo.
  process.env.MFA_ENC_KEY = perlu(env, "MFA_ENC_KEY");
  process.env.KTU_LINGKUNGAN = "staging";
  const diisi = await seed(koneksi(env, "ktu_owner"), perlu(env, "DEMO_PASSWORD"));
  console.log(diisi ? "  data sintetis diisi" : "  data sintetis dilewati (database sudah berisi pengguna)");
}

main().then(() => {
  if (process.argv.includes("--periksa-saja")) console.log("Selesai (periksa saja). Untuk menerapkan: jalankan ulang tanpa --periksa-saja.");
  else console.log("Selesai. Lanjutkan: npm run staging:verifikasi");
}).catch((e) => {
  console.error(`GAGAL: ${(e as Error).message}`);
  process.exit(1);
});
