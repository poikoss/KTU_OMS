// npm run staging:verifikasi [-- --berkas <path>] [--rujukan <nama_db_lokal>]
// Memverifikasi database staging. Hanya membaca (uji RLS memakai transaksi yang di-ROLLBACK).
// --rujukan: database lokal hasil migrasi+seed yang bersih, untuk membandingkan skema, jumlah baris, dan
//            jumlah baris yang terlihat per peran demo (paritas RLS). Database pengembangan ktu_oms TIDAK diubah.
// Keluaran: LULUS / GAGAL / TIDAK DIUJI per cek. Tidak mencetak rahasia.
import { readdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { ROOT, loadEnv } from "../env";
import { argBerkas, bacaEnvStaging, cek, koneksi, selesai } from "./umum";
import { beda, sidik } from "./katalog";

const LOGIN_DEMO = ["admin.demo", "manajemen.demo", "gudang.demo", "site.demo", "beli.demo", "timekeeper.demo", "hr.demo"];

function argRujukan(): string | null {
  const i = process.argv.indexOf("--rujukan");
  return i >= 0 ? process.argv[i + 1] ?? null : null;
}

function koneksiRujukan(db: string, peran: "ktu_owner" | "ktu_app") {
  loadEnv(); // kredensial lokal dibaca kode, tidak dicetak
  if (db === "ktu_oms") throw new Error("Rujukan harus database bersih terpisah, bukan ktu_oms (data pengembangan).");
  return new Client({
    host: "127.0.0.1", port: Number(process.env.PG_PORT), database: db, user: peran,
    password: peran === "ktu_owner" ? process.env.KTU_OWNER_PASSWORD : process.env.KTU_APP_PASSWORD,
  });
}

async function jumlahBaris(db: Client): Promise<Record<string, number>> {
  const t = (await db.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                               WHERE n.nspname='public' AND c.relkind='r' ORDER BY 1`)).rows.map((r) => r.relname as string);
  const out: Record<string, number> = {};
  for (const x of t) out[x] = Number((await db.query(`SELECT count(*) n FROM public.${JSON.stringify(x)}`)).rows[0].n);
  return out;
}

/** Jumlah baris yang terlihat oleh ktu_app per akun demo (RLS aktif), dalam transaksi yang di-ROLLBACK. */
async function terlihatPerPeran(app: Client, own: Client): Promise<Record<string, Record<string, number>>> {
  const ids = Object.fromEntries((await own.query("SELECT login_id, id FROM pengguna WHERE login_id = ANY($1)", [LOGIN_DEMO])).rows.map((x) => [x.login_id, x.id as string]));
  const tabel = (await app.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','v') AND has_any_column_privilege(c.oid, 'SELECT') ORDER BY 1`)).rows.map((r) => r.relname as string);
  const out: Record<string, Record<string, number>> = {};
  for (const login of LOGIN_DEMO) {
    await app.query("BEGIN");
    try {
      const id = ids[login];
      if (!id) { out[login] = {}; await app.query("ROLLBACK"); continue; }
      await app.query("SELECT set_config('app.user_id', $1, true)", [id]);
      out[login] = {};
      for (const t of tabel) {
        await app.query("SAVEPOINT s");
        try {
          out[login][t] = Number((await app.query(`SELECT count(*) n FROM public.${JSON.stringify(t)}`)).rows[0].n);
          await app.query("RELEASE SAVEPOINT s");
        } catch {
          out[login][t] = -1; // tidak berhak (mis. hanya hak kolom tertentu)
          await app.query("ROLLBACK TO SAVEPOINT s");
        }
      }
    } finally {
      await app.query("ROLLBACK");
    }
  }
  return out;
}

async function main() {
  const env = bacaEnvStaging(argBerkas());
  const rujukan = argRujukan();
  const own = new Client(koneksi(env, "ktu_owner"));
  const app = new Client(koneksi(env, "ktu_app"));
  await own.connect();
  await app.connect();
  try {
    const remote = !!env.STAGING_DB_SSL_CA_FILE;
    cek("Koneksi ktu_owner & ktu_app", true);
    // Diperiksa di sisi klien: soket TLS dan sertifikat server lolos verifikasi CA.
    const soket = (c: Client) => (c as unknown as { connection: { stream: { encrypted?: boolean; authorized?: boolean } } }).connection.stream;
    const tlsOk = [own, app].every((c) => soket(c).encrypted === true && soket(c).authorized === true);
    cek("TLS dengan sertifikat server terverifikasi (ktu_owner & ktu_app)", remote ? tlsOk : null,
      remote ? "" : "host lokal (simulasi) — wajib diuji ulang di Supabase asli");

    // Migrasi
    const berkas = readdirSync(path.join(ROOT, "db", "migrations")).filter((f) => f.endsWith(".sql")).sort();
    const jalan = (await own.query("SELECT nama FROM schema_migrasi ORDER BY 1")).rows.map((r) => r.nama);
    cek("Semua migrasi diterapkan, berurutan, tanpa tambahan", JSON.stringify(berkas) === JSON.stringify(jalan), `${jalan.length}/${berkas.length}`);

    // Peran
    const peran = (await own.query(`SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb,
        pg_has_role('ktu_app', 'ktu_owner', 'MEMBER') app_anggota_owner FROM pg_roles WHERE rolname IN ('ktu_owner','ktu_app')`)).rows;
    cek("ktu_owner & ktu_app tanpa SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB",
      peran.length === 2 && peran.every((r) => !r.rolsuper && !r.rolbypassrls && !r.rolcreaterole && !r.rolcreatedb));
    cek("ktu_app bukan anggota ktu_owner (tidak mewarisi hak pemilik)", peran.length === 2 && !peran[0].app_anggota_owner);

    // RLS
    const tanpaRls = (await own.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity`)).rows.map((r) => r.relname);
    cek("RLS aktif di semua tabel public", tanpaRls.length === 0, tanpaRls.join(", "));

    // Paparan ke peran Data API Supabase & PUBLIC
    const peranApi = (await own.query(`SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')`)).rows.map((r) => r.rolname as string);
    if (peranApi.length === 0) cek("anon/authenticated tidak punya hak apa pun", null, "peran tidak ada (bukan Supabase)");
    for (const r of peranApi) {
      const n = (await own.query(`SELECT
          (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind IN ('r','v','S') AND (has_any_column_privilege($1, c.oid, 'SELECT,INSERT,UPDATE')
              OR has_table_privilege($1, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))) tabel,
          (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='public' AND has_function_privilege($1, p.oid, 'EXECUTE')
              AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')) fungsi`, [r])).rows[0];
      cek(`Peran ${r} (Data API) tanpa akses tabel/view/sequence/fungsi aplikasi`, Number(n.tabel) === 0 && Number(n.fungsi) === 0,
        `tabel=${n.tabel}, fungsi=${n.fungsi}`);
    }
    const fPublik = (await own.query(`SELECT p.oid::regprocedure::text f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')
          AND (p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))`)).rows.map((r) => r.f);
    cek("Tidak ada fungsi aplikasi yang bisa dieksekusi PUBLIC", fPublik.length === 0, fPublik.slice(0, 5).join(", "));
    const definerTanpaPath = (await own.query(`SELECT p.oid::regprocedure::text f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.prosecdef AND NOT coalesce(array_to_string(p.proconfig, ',') LIKE '%search_path=%', false)`)).rows.map((r) => r.f);
    cek("Semua fungsi SECURITY DEFINER mengunci search_path", definerTanpaPath.length === 0, definerTanpaPath.join(", "));
    const kredensialTertutup = await app.query("SELECT password_hash FROM pengguna LIMIT 1").then(() => false, () => true);
    cek("ktu_app tidak bisa membaca kolom password_hash/mfa_secret langsung", kredensialTertutup);

    // Integritas
    const belumValid = Number((await own.query(`SELECT count(*) n FROM pg_constraint co JOIN pg_namespace n ON n.oid=co.connamespace
        WHERE n.nspname='public' AND NOT co.convalidated`)).rows[0].n);
    cek("Semua constraint tervalidasi (tidak ada NOT VALID)", belumValid === 0, `${belumValid}`);
    const fk = (await own.query(`SELECT co.conname, cl.relname t, fr.relname r,
          (SELECT array_agg(attname::text ORDER BY k.i) FROM unnest(co.conkey) WITH ORDINALITY k(n, i) JOIN pg_attribute a ON a.attrelid=co.conrelid AND a.attnum=k.n) kol,
          (SELECT array_agg(attname::text ORDER BY k.i) FROM unnest(co.confkey) WITH ORDINALITY k(n, i) JOIN pg_attribute a ON a.attrelid=co.confrelid AND a.attnum=k.n) rkol
        FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid JOIN pg_class fr ON fr.oid=co.confrelid
        JOIN pg_namespace n ON n.oid=co.connamespace WHERE n.nspname='public' AND co.contype='f'`)).rows;
    let yatim = 0;
    const id = (s: string) => JSON.stringify(s);
    for (const f of fk) {
      const kol = f.kol as string[], rkol = f.rkol as string[];
      const sql = `SELECT count(*) n FROM public.${id(f.t)} x WHERE ${kol.map((k) => `x.${id(k)} IS NOT NULL`).join(" AND ")}
        AND NOT EXISTS (SELECT 1 FROM public.${id(f.r)} y WHERE ${kol.map((k, i) => `y.${id(rkol[i])} = x.${id(k)}`).join(" AND ")})`;
      yatim += Number((await own.query(sql)).rows[0].n);
    }
    cek(`Integritas relasi: ${fk.length} foreign key tanpa baris yatim`, yatim === 0, `${yatim} baris yatim`);

    // Data sintetis saja
    const nonDemo = Number((await own.query(`SELECT count(*) n FROM pengguna WHERE login_id NOT LIKE '%.demo'`)).rows[0].n);
    const barangAsli = Number((await own.query(`SELECT count(*) n FROM barang WHERE part_number NOT LIKE 'DEMO-%'`)).rows[0].n);
    const nik = Number((await own.query(`SELECT count(*) n FROM karyawan WHERE status_kepegawaian <> 'Contoh'`)).rows[0].n);
    cek("Hanya data sintetis (akun *.demo, barang DEMO-*, karyawan 'Contoh')", nonDemo + barangAsli + nik === 0,
      `akun lain=${nonDemo}, barang lain=${barangAsli}, karyawan lain=${nik}`);
    const pengaturan = (await own.query(`SELECT kunci, status FROM pengaturan ORDER BY 1`)).rows;
    cek("Pengaturan yang menunggu keputusan KTU tetap SEMENTARA", pengaturan.length > 0 && pengaturan.every((p) => p.status === "SEMENTARA"),
      pengaturan.map((p) => `${p.kunci}=${p.status}`).join(", "));

    const baris = await jumlahBaris(own);
    console.log(`Jumlah baris staging: ${Object.entries(baris).filter(([, n]) => n > 0).map(([t, n]) => `${t}=${n}`).join(", ")}`);

    if (!rujukan) {
      cek("Skema identik dengan rujukan lokal", null, "--rujukan tidak diberikan");
      cek("Jumlah baris sama dengan rujukan", null, "--rujukan tidak diberikan");
      cek("Paritas RLS 7 peran demo", null, "--rujukan tidak diberikan");
    } else {
      const rOwn = koneksiRujukan(rujukan, "ktu_owner"), rApp = koneksiRujukan(rujukan, "ktu_app");
      await rOwn.connect();
      await rApp.connect();
      try {
        const d = beda(await sidik(rOwn), await sidik(own));
        const ringkas = Object.entries(d).map(([k, v]) => `${k}: -${v.hanyaA.length}/+${v.hanyaB.length}`).join("; ");
        cek(`Skema identik dengan rujukan '${rujukan}' (tabel, kolom, constraint, indeks, kebijakan RLS, fungsi, trigger, view, hak ktu_app, migrasi)`,
          Object.keys(d).length === 0, ringkas);
        for (const [k, v] of Object.entries(d)) {
          for (const x of v.hanyaA.slice(0, 3)) console.log(`   [${k}] hanya di rujukan: ${x.slice(0, 200)}`);
          for (const x of v.hanyaB.slice(0, 3)) console.log(`   [${k}] hanya di staging: ${x.slice(0, 200)}`);
        }
        const rb = await jumlahBaris(rOwn);
        // Tabel log (audit/sesi/percobaan login/kunci aksi) bertambah karena aktivitas, jadi tidak dibandingkan.
        const LOG = new Set(["audit_log", "sesi", "percobaan_login", "kunci_aksi"]);
        const selisih = Object.keys({ ...rb, ...baris }).filter((t) => !LOG.has(t) && rb[t] !== baris[t]).map((t) => `${t}: ${rb[t]}→${baris[t]}`);
        cek("Jumlah baris data sintetis sama dengan rujukan (di luar tabel log)", selisih.length === 0, selisih.join(", "));
        const [a, b] = [await terlihatPerPeran(rApp, rOwn), await terlihatPerPeran(app, own)];
        const bedaRls: string[] = [];
        for (const l of LOGIN_DEMO) for (const t of Object.keys({ ...a[l], ...b[l] })) {
          if (LOG.has(t)) continue;
          if (a[l]?.[t] !== b[l]?.[t]) bedaRls.push(`${l}/${t}: ${a[l]?.[t]}→${b[l]?.[t]}`);
        }
        const nTabel = Object.keys(b["admin.demo"] ?? {}).length;
        cek(`Paritas RLS: baris terlihat per peran sama dengan rujukan (7 akun demo × ${nTabel} tabel/view)`, bedaRls.length === 0 && nTabel > 0,
          bedaRls.slice(0, 8).join(", "));
        const gudangLihatSemua = b["gudang.demo"]?.pengguna_peran === b["admin.demo"]?.pengguna_peran;
        cek("RLS menyaring: akun Gudang tidak melihat semua pengguna_peran seperti Admin", !gudangLihatSemua,
          `gudang=${b["gudang.demo"]?.pengguna_peran}, admin=${b["admin.demo"]?.pengguna_peran}`);
      } finally {
        await rOwn.end();
        await rApp.end();
      }
    }
  } finally {
    await own.end();
    await app.end();
  }
  selesai();
}

main().catch((e) => { console.error(`GAGAL: ${(e as Error).message}`); process.exit(1); });
