-- Lapis kedua untuk modul insentif (struktur saja; perhitungan tetap TIDAK aktif, TERTUNDA Q-INC).
--
-- 1) Ritase: hanya terbaca/tercatat sesuai cakupan site, dan tidak bisa diubah/dihapus.
--    Cara mengoreksi ritase yang salah catat belum diputuskan KTU; sampai saat itu catatan tetap utuh.
ALTER TABLE ritase ENABLE ROW LEVEL SECURITY;
CREATE POLICY ritase_baca ON ritase FOR SELECT TO ktu_app
  USING (app_peran() IN ('ADMIN','MANAJEMEN') OR (app_izin('insentif.lihat') AND app_site_ok(site_id)));
CREATE POLICY ritase_tambah ON ritase FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR (app_izin('ritase.buat') AND app_site_ok(site_id))));
REVOKE UPDATE, DELETE ON ritase FROM ktu_app;
CREATE TRIGGER ritase_tetap BEFORE UPDATE OR DELETE ON ritase FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER ritase_tetap_trunc BEFORE TRUNCATE ON ritase FOR EACH STATEMENT EXECUTE FUNCTION tolak_ubah();

-- 2) Versi aturan: isi (nilai, cakupan, masa berlaku, alasan, pembuat) tidak bisa diubah setelah diajukan.
--    Yang boleh berubah hanya keputusan, sekali, dari DIAJUKAN. Versi baru = baris baru.
CREATE FUNCTION aturan_versi_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Versi aturan tidak boleh dihapus' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'DIAJUKAN'
     OR NEW.kode_aturan IS DISTINCT FROM OLD.kode_aturan OR NEW.versi IS DISTINCT FROM OLD.versi
     OR NEW.cakupan IS DISTINCT FROM OLD.cakupan OR NEW.nilai IS DISTINCT FROM OLD.nilai
     OR NEW.berlaku_mulai IS DISTINCT FROM OLD.berlaku_mulai OR NEW.berlaku_sampai IS DISTINCT FROM OLD.berlaku_sampai
     OR NEW.alasan IS DISTINCT FROM OLD.alasan OR NEW.dibuat_oleh IS DISTINCT FROM OLD.dibuat_oleh
     OR NEW.dibuat_pada IS DISTINCT FROM OLD.dibuat_pada THEN
    RAISE EXCEPTION 'Isi versi aturan tidak boleh diubah; ajukan versi baru' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aturan_versi_tetap BEFORE UPDATE OR DELETE ON aturan_versi FOR EACH ROW EXECUTE FUNCTION aturan_versi_tetap();

-- 3) Periode insentif: hanya dibuat (status PERSIAPAN), tidak diubah/dihapus lewat aplikasi.
REVOKE UPDATE, DELETE ON insentif_periode FROM ktu_app;
