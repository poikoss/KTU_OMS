-- R1 tahap 2b (9 Des 2026), lanjutan migrasi 015 — temuan saat menguji 015 lewat SQL langsung:
--   G. Kebijakan lama (002) di stok_mutasi, koreksi_stok, penerimaan, surat_jalan hanya memeriksa lokasi, tanpa izin.
--   F. Fungsi SECURITY DEFINER dikunci ke search_path "public, pg_temp" (pertahanan berlapis terhadap tabel sementara).

-- ================================================================== G. kebijakan lama yang hanya memeriksa lokasi
-- Temuan R1 tahap 2: stok_mutasi, koreksi_stok, penerimaan, surat_jalan (migrasi 002) hanya memeriksa cakupan
-- lokasi, tanpa izin. Pengguna berpenugasan global tanpa izin stok (mis. HR) bisa membaca ledger, bahkan menambah
-- mutasi atau memutus koreksi lewat SQL. Diganti dengan pemeriksaan izin + lokasi PADA PENUGASAN YANG SAMA.
CREATE FUNCTION app_izin_gudang(p_izin text[], g uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN app_peran() = 'ADMIN' THEN true
    WHEN app_peran() = 'KARYAWAN' THEN EXISTS (
      SELECT 1 FROM pengguna_peran pp JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif
      WHERE pp.pengguna_id = app_uid() AND pf.izin && p_izin
        AND ((pp.site_id IS NULL AND pp.gudang_id IS NULL) OR pp.gudang_id = g
             OR pp.site_id = (SELECT site_id FROM gudang WHERE id = g)))
    ELSE false END
$$;
CREATE FUNCTION app_izin_site(p_izin text[], s uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN app_peran() = 'ADMIN' THEN true
    WHEN app_peran() = 'KARYAWAN' THEN EXISTS (
      SELECT 1 FROM pengguna_peran pp JOIN peran_fungsional pf ON pf.kode = pp.peran_kode AND pf.aktif
      WHERE pp.pengguna_id = app_uid() AND pf.izin && p_izin
        AND ((pp.site_id IS NULL AND pp.gudang_id IS NULL) OR pp.site_id = s
             OR (SELECT site_id FROM gudang WHERE id = pp.gudang_id) = s))
    ELSE false END
$$;
-- Penyetuju yang ditugaskan untuk site tempat gudang g berada (atau semua site).
CREATE FUNCTION app_tugas_gudang(p_jenis text[], g uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT app_tugas(p_jenis, (SELECT site_id FROM gudang WHERE id = g))
$$;
REVOKE ALL ON FUNCTION app_izin_gudang(text[], uuid), app_izin_site(text[], uuid), app_tugas_gudang(text[], uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_izin_gudang(text[], uuid), app_izin_site(text[], uuid), app_tugas_gudang(text[], uuid) TO ktu_app;

-- Ledger stok. Dibaca oleh pemegang izin terkait stok di gudang itu (master.lihat ikut: detail barang & daftar
-- gudang menampilkan saldo), penyetuju koreksi/retur, dan pimpinan. Ditulis sesuai SUMBER mutasi.
DROP POLICY stok_mutasi_baca ON stok_mutasi;
DROP POLICY stok_mutasi_tambah ON stok_mutasi;
CREATE POLICY stok_mutasi_baca ON stok_mutasi FOR SELECT TO ktu_app USING (
  app_pimpinan()
  OR app_izin_gudang(ARRAY['stok.lihat','master.lihat','laporan.lihat','stok.masuk.buat','stok.keluar.buat','koreksi.buat',
                           'sj.buat','penerimaan.buat','penerimaan.lihat'], gudang_id)
  OR app_tugas_gudang(ARRAY['KOREKSI_STOK','RETUR'], gudang_id));
CREATE POLICY stok_mutasi_tambah ON stok_mutasi FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND (
       app_peran() = 'ADMIN'
    OR (sumber = 'MANUAL' AND jenis = 'MASUK' AND qty > 0 AND app_izin_gudang(ARRAY['stok.masuk.buat'], gudang_id))
    OR (sumber = 'MANUAL' AND jenis = 'KELUAR' AND qty < 0 AND app_izin_gudang(ARRAY['stok.keluar.buat'], gudang_id))
    OR (sumber = 'SURAT_JALAN' AND qty < 0 AND app_izin_gudang(ARRAY['sj.buat'], gudang_id))
    OR (sumber = 'PENERIMAAN_PO' AND qty > 0 AND app_izin_gudang(ARRAY['penerimaan.buat'], gudang_id))
    OR (sumber = 'RETUR' AND qty < 0 AND app_tugas_gudang(ARRAY['RETUR'], gudang_id))
    OR (sumber = 'KOREKSI' AND app_tugas_gudang(ARRAY['KOREKSI_STOK'], gudang_id))));

-- Koreksi stok: diajukan pemegang koreksi.buat di gudang itu; diputus penyetuju yang ditugaskan, bukan pembuat.
DROP POLICY koreksi_stok_semua ON koreksi_stok;
CREATE POLICY koreksi_stok_lihat ON koreksi_stok FOR SELECT TO ktu_app USING (
  app_pimpinan() OR dibuat_oleh = app_uid()
  OR app_izin_gudang(ARRAY['stok.lihat','koreksi.buat','laporan.lihat'], gudang_id) OR app_tugas_gudang(ARRAY['KOREKSI_STOK'], gudang_id));
CREATE POLICY koreksi_stok_tambah ON koreksi_stok FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND status = 'DIAJUKAN' AND app_izin_gudang(ARRAY['koreksi.buat'], gudang_id));
CREATE POLICY koreksi_stok_putus ON koreksi_stok FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid()
         OR app_izin_gudang(ARRAY['stok.lihat','koreksi.buat','laporan.lihat'], gudang_id) OR app_tugas_gudang(ARRAY['KOREKSI_STOK'], gudang_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas_gudang(ARRAY['KOREKSI_STOK'], gudang_id)));

-- Penerimaan barang: dicatat pemegang penerimaan.buat di gudang itu untuk PO yang terlihat; tidak pernah diubah.
DROP POLICY penerimaan_semua ON penerimaan;
REVOKE UPDATE ON penerimaan FROM ktu_app;
CREATE POLICY penerimaan_lihat ON penerimaan FOR SELECT TO ktu_app USING (
  app_pimpinan() OR dibuat_oleh = app_uid()
  OR app_izin_gudang(ARRAY['penerimaan.lihat','penerimaan.buat'], gudang_id)
  OR EXISTS (SELECT 1 FROM po WHERE po.id = penerimaan.po_id));
CREATE POLICY penerimaan_tambah ON penerimaan FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND app_izin_gudang(ARRAY['penerimaan.buat'], gudang_id)
  AND EXISTS (SELECT 1 FROM po WHERE po.id = penerimaan.po_id));

-- Surat jalan: dibuat/dikirim/dibatalkan pemegang sj.buat di gudang asal; diterima pemegang sj.terima di site tujuan.
DROP POLICY surat_jalan_semua ON surat_jalan;
CREATE POLICY surat_jalan_lihat ON surat_jalan FOR SELECT TO ktu_app USING (
  app_pimpinan() OR dibuat_oleh = app_uid()
  OR app_izin_gudang(ARRAY['sj.lihat','sj.buat'], gudang_asal_id) OR app_izin_site(ARRAY['sj.lihat','sj.terima'], site_tujuan_id));
CREATE POLICY surat_jalan_tambah ON surat_jalan FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND status = 'DRAF' AND app_izin_gudang(ARRAY['sj.buat'], gudang_asal_id));
CREATE POLICY surat_jalan_ubah ON surat_jalan FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid()
         OR app_izin_gudang(ARRAY['sj.lihat','sj.buat'], gudang_asal_id) OR app_izin_site(ARRAY['sj.lihat','sj.terima'], site_tujuan_id))
  WITH CHECK (app_izin_gudang(ARRAY['sj.buat'], gudang_asal_id) OR app_izin_site(ARRAY['sj.terima'], site_tujuan_id));

-- ================================================================== F. pengerasan fungsi SECURITY DEFINER
-- Tanpa pg_temp di akhir, PostgreSQL mencari tabel sementara LEBIH DULU; tabel sementara bernama "pengguna" bisa
-- membajak fungsi DEFINER. Saat ini ktu_app tidak punya hak TEMP/CREATE (setup.ts), tetapi dikunci juga di sini
-- agar aman bila hak database di server lain berbeda.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;
