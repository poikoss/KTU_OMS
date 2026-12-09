-- 018: Pengerasan untuk database terkelola (Supabase) — tanpa mengubah hak ktu_app.
--
-- Di Supabase, peran anon/authenticated (Data API/PostgREST & GraphQL) mewarisi semua hak PUBLIC.
-- Fungsi yang dibuat tanpa REVOKE otomatis bisa dieksekusi PUBLIC. Migrasi ini:
--   1) mencabut EXECUTE dari PUBLIC untuk SEMUA fungsi aplikasi milik ktu_owner di skema public
--      (fungsi ekstensi seperti pgcrypto tidak disentuh), lalu memberikannya hanya ke ktu_app
--      → ktu_app tetap bisa menjalankan semua fungsi yang sebelumnya bisa ia jalankan;
--   2) mengatur hak bawaan agar fungsi/tabel/sequence baru milik ktu_owner tidak otomatis terbuka;
--   3) menyalakan RLS di schema_migrasi (tanpa kebijakan: hanya pemilik yang bisa membaca).
-- Trigger tetap berjalan (hak EXECUTE tidak diperiksa saat trigger dipicu).

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO ktu_app', f);
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;

ALTER TABLE schema_migrasi ENABLE ROW LEVEL SECURITY;
