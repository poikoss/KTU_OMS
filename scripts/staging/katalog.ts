// Sidik skema (tanpa data) untuk membandingkan database lokal dan staging.
// Semua keluaran dinormalisasi & diurutkan sehingga dua database dengan migrasi yang sama menghasilkan sidik identik
// (nama/OID internal, pemberi hak, dan perbedaan format antarversi PostgreSQL tidak ikut dibandingkan).
import type { Client } from "pg";

export type Sidik = Record<string, string[]>;

const Q: Record<string, string> = {
  tabel: `SELECT c.relname || ' rls=' || c.relrowsecurity || ' force=' || c.relforcerowsecurity
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')`,
  kolom: `SELECT c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END
                 || coalesce(' DEFAULT ' || pg_get_expr(d.adbin, d.adrelid), '') || CASE WHEN a.attgenerated <> '' THEN ' GENERATED' ELSE '' END
            FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
            LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
           WHERE n.nspname='public' AND c.relkind IN ('r','p','v') AND a.attnum > 0 AND NOT a.attisdropped`,
  // contype 'n' (NOT NULL sebagai constraint) hanya ada di PG18; nullability sudah tercakup di 'kolom'.
  constraint: `SELECT cl.relname || ' ' || co.contype::text || ' ' || pg_get_constraintdef(co.oid) || ' valid=' || co.convalidated
            FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid JOIN pg_namespace n ON n.oid=co.connamespace
           WHERE n.nspname='public' AND co.contype IN ('c','f','p','u','x')`,
  indeks: `SELECT regexp_replace(indexdef, '^CREATE (UNIQUE )?INDEX \\S+ ', 'CREATE \\1INDEX ') FROM pg_indexes WHERE schemaname='public'`,
  kebijakan: `SELECT tablename || ' ' || policyname || ' ' || permissive || ' ' || cmd || ' to=' || array_to_string(roles, ',')
                 || ' using=' || coalesce(qual, '-') || ' check=' || coalesce(with_check, '-') FROM pg_policies WHERE schemaname='public'`,
  fungsi: `SELECT p.oid::regprocedure::text || ' definer=' || p.prosecdef || ' vol=' || p.provolatile::text
                 || ' cfg=' || coalesce(array_to_string(p.proconfig, ','), '-') || ' md5=' || md5(p.prosrc)
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')`,
  trigger: `SELECT c.relname || ' ' || t.tgname || ' ' || regexp_replace(pg_get_triggerdef(t.oid), '^CREATE (CONSTRAINT )?TRIGGER \\S+ ', '')
            FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND NOT t.tgisinternal`,
  view: `SELECT c.relname || ' opsi=' || coalesce(array_to_string(c.reloptions, ','), '-') || ' md5=' || md5(pg_get_viewdef(c.oid))
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='v'`,
  // Hak ktu_app (tabel, kolom, fungsi, sequence) — inti model keamanan selain RLS.
  hak_ktu_app: `SELECT 'tabel ' || c.relname || ' ' || a.privilege_type
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace, aclexplode(c.relacl) a
           WHERE n.nspname='public' AND a.grantee = 'ktu_app'::regrole
          UNION ALL
          SELECT 'kolom ' || c.relname || '.' || at.attname || ' ' || a.privilege_type
            FROM pg_attribute at JOIN pg_class c ON c.oid=at.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace, aclexplode(at.attacl) a
           WHERE n.nspname='public' AND a.grantee = 'ktu_app'::regrole
          UNION ALL
          SELECT 'fungsi ' || p.oid::regprocedure::text
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND has_function_privilege('ktu_app', p.oid, 'EXECUTE')
             AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')`,
  migrasi: `SELECT nama FROM schema_migrasi`,
};

export async function sidik(db: Client): Promise<Sidik> {
  const out: Sidik = {};
  for (const [k, q] of Object.entries(Q)) out[k] = (await db.query(q)).rows.map((r) => String(Object.values(r)[0])).sort();
  return out;
}

export function beda(a: Sidik, b: Sidik): Record<string, { hanyaA: string[]; hanyaB: string[] }> {
  const out: Record<string, { hanyaA: string[]; hanyaB: string[] }> = {};
  for (const k of Object.keys(Q)) {
    const sa = new Set(a[k]), sb = new Set(b[k]);
    const hanyaA = a[k].filter((x) => !sb.has(x)), hanyaB = b[k].filter((x) => !sa.has(x));
    if (hanyaA.length || hanyaB.length) out[k] = { hanyaA, hanyaB };
  }
  return out;
}
