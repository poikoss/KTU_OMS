-- Hak akses database minimum dan RLS (lapis kedua otorisasi).
-- ktu_app = akun yang dipakai aplikasi. Bukan pemilik tabel, bukan superuser,
-- tidak bisa melewati RLS, tidak bisa UPDATE/DELETE catatan audit dan ledger.

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ktu_app;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO ktu_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ktu_app;
REVOKE ALL ON schema_migrasi FROM ktu_app;

-- Catatan tetap: hanya tambah dan baca.
REVOKE UPDATE ON audit_log, stok_mutasi, persetujuan, po_baris_revisi,
  penerimaan_baris, faktur_baris, retur_baris, nota_baris FROM ktu_app;

-- Penghapusan hanya untuk data teknis/penugasan.
GRANT DELETE ON sesi, percobaan_login, pengguna_peran, penugasan_persetujuan TO ktu_app;

-- ------------------------------------------------------------- fungsi konteks
-- Aplikasi mengisi app.user_id di setiap transaksi (lihat src/lib/db.ts).
CREATE FUNCTION app_uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;

CREATE FUNCTION app_peran() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT peran_dasar FROM pengguna WHERE id = app_uid() AND aktif
$$;

-- Apakah pengguna saat ini boleh melihat/mencatat data di gudang g?
CREATE FUNCTION app_gudang_ok(g uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN app_peran() IN ('ADMIN','MANAJEMEN') THEN true
    WHEN app_peran() = 'KARYAWAN' THEN EXISTS (
      SELECT 1 FROM pengguna_peran pp
      JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif
      WHERE pp.pengguna_id = app_uid()
        AND ((pp.site_id IS NULL AND pp.gudang_id IS NULL)
             OR pp.gudang_id = g
             OR pp.site_id = (SELECT site_id FROM gudang WHERE id = g)))
    ELSE false END
$$;

CREATE FUNCTION app_site_ok(s uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN app_peran() IN ('ADMIN','MANAJEMEN') THEN true
    WHEN app_peran() = 'KARYAWAN' THEN EXISTS (
      SELECT 1 FROM pengguna_peran pp
      JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif
      WHERE pp.pengguna_id = app_uid()
        AND ((pp.site_id IS NULL AND pp.gudang_id IS NULL)
             OR pp.site_id = s
             OR (SELECT site_id FROM gudang WHERE id = pp.gudang_id) = s))
    ELSE false END
$$;

-- Apakah pengguna saat ini memegang izin tertentu (Admin: selalu)?
CREATE FUNCTION app_izin(p_izin text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN app_peran() = 'ADMIN' THEN true
    WHEN app_peran() = 'KARYAWAN' THEN EXISTS (
      SELECT 1 FROM pengguna_peran pp
      JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif
      WHERE pp.pengguna_id = app_uid() AND p_izin = ANY (pf.izin))
    ELSE false END
$$;

REVOKE ALL ON FUNCTION app_peran(), app_gudang_ok(uuid), app_site_ok(uuid), app_izin(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_uid(), app_peran(), app_gudang_ok(uuid), app_site_ok(uuid), app_izin(text) TO ktu_app;

-- ------------------------------------------------------------- RLS
ALTER TABLE stok_mutasi ENABLE ROW LEVEL SECURITY;
CREATE POLICY stok_mutasi_baca ON stok_mutasi FOR SELECT TO ktu_app USING (app_gudang_ok(gudang_id));
CREATE POLICY stok_mutasi_tambah ON stok_mutasi FOR INSERT TO ktu_app WITH CHECK (app_gudang_ok(gudang_id) AND dibuat_oleh = app_uid());

ALTER TABLE koreksi_stok ENABLE ROW LEVEL SECURITY;
CREATE POLICY koreksi_stok_semua ON koreksi_stok FOR ALL TO ktu_app USING (app_gudang_ok(gudang_id)) WITH CHECK (app_gudang_ok(gudang_id));

ALTER TABLE penerimaan ENABLE ROW LEVEL SECURITY;
CREATE POLICY penerimaan_semua ON penerimaan FOR ALL TO ktu_app USING (app_gudang_ok(gudang_id)) WITH CHECK (app_gudang_ok(gudang_id));

ALTER TABLE surat_jalan ENABLE ROW LEVEL SECURITY;
CREATE POLICY surat_jalan_semua ON surat_jalan FOR ALL TO ktu_app
  USING (app_gudang_ok(gudang_asal_id) OR app_site_ok(site_tujuan_id))
  WITH CHECK (app_gudang_ok(gudang_asal_id) OR app_site_ok(site_tujuan_id));

ALTER TABLE karyawan_pribadi ENABLE ROW LEVEL SECURITY;
CREATE POLICY karyawan_pribadi_semua ON karyawan_pribadi FOR ALL TO ktu_app
  USING (app_izin('karyawan.pribadi.lihat'))
  WITH CHECK (app_izin('karyawan.pribadi.kelola'));

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_baca ON audit_log FOR SELECT TO ktu_app
  USING (app_peran() IN ('ADMIN','MANAJEMEN') OR pengguna_id = app_uid());
CREATE POLICY audit_log_tambah ON audit_log FOR INSERT TO ktu_app WITH CHECK (true);
