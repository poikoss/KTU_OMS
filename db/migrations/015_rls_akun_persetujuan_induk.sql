-- R1 tahap 2 (9 Des 2026): RLS untuk tabel yang tersisa setelah migrasi 014.
--   A. Akun & sesi: pengguna, sesi, percobaan_login (+ hak kolom rahasia, fungsi masuk khusus)
--   B. Peran & persetujuan: peran_fungsional, pengguna_peran, penugasan_persetujuan, persetujuan
--   C. Data induk: barang, barang_kode_lama, site, gudang, satuan, kategori
--   D. Insentif: insentif_periode, aturan_versi
--   E. Baris & teknis: koreksi_stok_baris, surat_jalan_baris, nomor_urut
-- Pengecualian satu-satunya: schema_migrasi (ktu_app tidak punya hak apa pun; lihat STATUS_IMPLEMENTASI).
--
-- Model ancaman: RLS adalah lapis KEDUA terhadap bug lapis aplikasi. Identitas (app.user_id) diisi aplikasi
-- setelah sesi diverifikasi; akun ktu_app yang dicuri tetap bisa mengaku siapa saja. Karena itu fungsi
-- SECURITY DEFINER di sini sengaja sempit: tidak menerima id pengguna untuk tindakan yang menguntungkan
-- (selalu memakai app_uid()), tidak mengembalikan daftar, dan tidak membuka kolom rahasia selain yang
-- memang wajib untuk verifikasi password di aplikasi (argon2 berjalan di Node, bukan di database).

-- ================================================================== fungsi bantu
CREATE FUNCTION app_tugas_ada(p_jenis text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_peran() IS NOT NULL AND EXISTS (
    SELECT 1 FROM penugasan_persetujuan t WHERE t.pengguna_id = app_uid() AND t.jenis_dokumen = ANY (p_jenis))
$$;
REVOKE ALL ON FUNCTION app_tugas_ada(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_tugas_ada(text[]) TO ktu_app;

-- ================================================================== A. akun & sesi
-- Kolom rahasia tidak bisa dibaca lewat kueri biasa oleh siapa pun, termasuk Admin.
REVOKE SELECT ON pengguna FROM ktu_app;
GRANT SELECT (id, login_id, nama_tampil, karyawan_id, peran_dasar, wajib_ganti_password, mfa_aktif, aktif,
              gagal_login, terkunci_sampai, terakhir_login, dibuat_pada, dibuat_oleh) ON pengguna TO ktu_app;

ALTER TABLE pengguna ENABLE ROW LEVEL SECURITY;
-- Baris akun (kolom non-rahasia): diri sendiri, pengelola akun (Admin), dan pembaca jejak audit
-- (Admin/Manajemen/pemegang audit.lihat: halaman audit menampilkan peran pelaku).
CREATE POLICY pengguna_lihat ON pengguna FOR SELECT TO ktu_app
  USING (id = app_uid() OR app_pimpinan() OR app_izin('akun.kelola') OR app_izin('audit.lihat'));
-- Perubahan akun hanya oleh pengelola akun. Perubahan milik sendiri (password, MFA) lewat fungsi auth_* di bawah,
-- sehingga pengguna tidak bisa mengubah peran_dasar/aktif/kunci miliknya sendiri lewat SQL.
CREATE POLICY pengguna_ubah ON pengguna FOR UPDATE TO ktu_app USING (app_izin('akun.kelola')) WITH CHECK (app_izin('akun.kelola'));
CREATE POLICY pengguna_tambah ON pengguna FOR INSERT TO ktu_app WITH CHECK (app_izin('akun.kelola') AND dibuat_oleh = app_uid());

-- Nama pengguna untuk tampilan "dibuat oleh / diputus oleh" di seluruh modul: hanya kolom non-sensitif,
-- hanya bagi pengguna yang sudah teridentifikasi. View berjalan dengan hak pemiliknya (tanpa kolom rahasia,
-- tanpa peran/status keamanan akun).
CREATE VIEW pengguna_nama WITH (security_barrier = true) AS
  SELECT id, login_id, nama_tampil, karyawan_id, aktif FROM pengguna WHERE app_peran() IS NOT NULL;
REVOKE ALL ON pengguna_nama FROM PUBLIC;
GRANT SELECT ON pengguna_nama TO ktu_app;

ALTER TABLE sesi ENABLE ROW LEVEL SECURITY;
REVOKE UPDATE ON sesi FROM ktu_app;                       -- terakhir_aktif diperbarui oleh auth_sesi()
CREATE POLICY sesi_lihat ON sesi FOR SELECT TO ktu_app USING (pengguna_id = app_uid() OR app_izin('akun.kelola'));
CREATE POLICY sesi_hapus ON sesi FOR DELETE TO ktu_app USING (pengguna_id = app_uid() OR app_izin('akun.kelola'));
-- Sesi baru hanya untuk diri sendiri; sesi "MFA lolos" hanya bila kode MFA baru saja diverifikasi (≤ 2 langkah
-- waktu / ±60 detik), sehingga sesi lolos-MFA tidak bisa dibuat tanpa verifikasi kode.
CREATE FUNCTION app_mfa_baru() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT mfa_aktif AND mfa_langkah_terakhir >= floor(extract(epoch FROM now()) / 30)::bigint - 2
                   FROM pengguna WHERE id = app_uid() AND aktif), false)
$$;
REVOKE ALL ON FUNCTION app_mfa_baru() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_mfa_baru() TO ktu_app;
CREATE POLICY sesi_tambah ON sesi FOR INSERT TO ktu_app WITH CHECK (pengguna_id = app_uid() AND (NOT mfa_lolos OR app_mfa_baru()));

ALTER TABLE percobaan_login ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON percobaan_login FROM ktu_app;  -- dicatat lewat auth_catat_percobaan()
CREATE POLICY percobaan_login_lihat ON percobaan_login FOR SELECT TO ktu_app USING (app_izin('akun.kelola'));

-- ------------------------------------------------------------------ fungsi masuk (sebelum identitas ada)
CREATE FUNCTION auth_gagal_ip(p_ip text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM percobaan_login WHERE ip = p_ip AND NOT berhasil AND waktu > now() - interval '15 minutes'
$$;

-- Satu baris per ID login persis (tanpa pola/daftar); baris dikunci sampai transaksi selesai.
-- Mengembalikan hash password karena verifikasi argon2 dilakukan di aplikasi. Secret MFA TIDAK dikembalikan.
CREATE FUNCTION auth_kredensial(p_login text)
RETURNS TABLE (id uuid, password_hash text, peran_dasar text, aktif boolean, gagal_login int,
               terkunci_sampai timestamptz, wajib_ganti_password boolean, mfa_aktif boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY SELECT p.id, p.password_hash, p.peran_dasar, p.aktif, p.gagal_login, p.terkunci_sampai, p.wajib_ganti_password, p.mfa_aktif
    FROM pengguna p WHERE p.login_id = p_login FOR UPDATE;
END $$;

CREATE FUNCTION auth_catat_percobaan(p_login text, p_ip text, p_berhasil boolean) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO percobaan_login (login_id, ip, berhasil) VALUES (left(p_login, 60), left(p_ip, 100), p_berhasil)
$$;

-- Hanya bisa MENAMBAH hitungan gagal / mengunci (tidak pernah membuka kunci).
CREATE FUNCTION auth_akun_gagal(p_pengguna uuid, p_batas int, p_menit int) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE pengguna SET
    gagal_login = (CASE WHEN terkunci_sampai IS NOT NULL THEN 0 ELSE gagal_login END) + 1,
    terkunci_sampai = CASE WHEN (CASE WHEN terkunci_sampai IS NOT NULL THEN 0 ELSE gagal_login END) + 1 >= greatest(p_batas, 1)
                           THEN now() + make_interval(mins => greatest(p_menit, 1)) ELSE NULL END
  WHERE id = p_pengguna AND (terkunci_sampai IS NULL OR terkunci_sampai <= now())
$$;

-- Masuk berhasil: hanya untuk identitas yang sudah dipasang aplikasi SETELAH password cocok.
CREATE FUNCTION auth_akun_berhasil() RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE pengguna SET gagal_login = 0, terkunci_sampai = NULL, terakhir_login = now()
  WHERE id = app_uid() AND aktif AND (terkunci_sampai IS NULL OR terkunci_sampai <= now())
$$;

-- Membaca sesi dari hash token (token asli hanya di cookie). Memperbarui terakhir_aktif paling sering 5 menit sekali.
CREATE FUNCTION auth_sesi(p_id text, p_diam_jam int)
RETURNS TABLE (sesi_id text, mfa_lolos boolean, id uuid, login_id text, nama_tampil text, peran_dasar text,
               karyawan_id uuid, mfa_aktif boolean, wajib_ganti_password boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE diam interval := make_interval(hours => least(greatest(p_diam_jam, 1), 24));
BEGIN
  UPDATE sesi s SET terakhir_aktif = now()
   WHERE s.id = p_id AND s.kedaluwarsa > now() AND s.terakhir_aktif > now() - diam AND s.terakhir_aktif < now() - interval '5 minutes';
  RETURN QUERY SELECT s.id, s.mfa_lolos, p.id, p.login_id, p.nama_tampil, p.peran_dasar, p.karyawan_id, p.mfa_aktif, p.wajib_ganti_password
    FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id
   WHERE s.id = p_id AND s.kedaluwarsa > now() AND p.aktif AND s.terakhir_aktif > now() - diam;
END $$;

-- Keluar: menghapus satu sesi berdasarkan hash token yang hanya diketahui pemegang cookie.
CREATE FUNCTION auth_hapus_sesi(p_id text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM sesi WHERE id = p_id
$$;

-- ------------------------------------------------------------------ fungsi milik sendiri (identitas wajib)
CREATE FUNCTION auth_hash_saya() RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE h text;
BEGIN
  SELECT password_hash INTO h FROM pengguna WHERE id = app_uid() AND aktif FOR UPDATE;
  RETURN h;
END $$;

CREATE FUNCTION auth_ganti_password(p_hash text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_hash IS NULL OR p_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'Format hash tidak sah' USING ERRCODE = 'check_violation'; END IF;
  UPDATE pengguna SET password_hash = p_hash, wajib_ganti_password = false WHERE id = app_uid() AND aktif;
  RETURN FOUND;
END $$;

CREATE FUNCTION auth_mfa_saya() RETURNS TABLE (mfa_secret_enc text, mfa_aktif boolean, mfa_langkah_terakhir bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY SELECT p.mfa_secret_enc, p.mfa_aktif, p.mfa_langkah_terakhir FROM pengguna p WHERE p.id = app_uid() AND p.aktif FOR UPDATE;
END $$;

-- Secret baru hanya bila MFA belum aktif dan belum ada secret (tidak bisa menimpa MFA yang aktif).
CREATE FUNCTION auth_mfa_secret_baru(p_enc text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE pengguna SET mfa_secret_enc = p_enc WHERE id = app_uid() AND aktif AND NOT mfa_aktif AND mfa_secret_enc IS NULL;
  RETURN FOUND;
END $$;

-- Kode MFA terverifikasi: langkah harus maju (kode tidak bisa dipakai ulang) dan dekat waktu sekarang.
CREATE FUNCTION auth_mfa_konfirmasi(p_langkah bigint) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE kini bigint := floor(extract(epoch FROM now()) / 30)::bigint;
BEGIN
  IF p_langkah IS NULL OR p_langkah < kini - 1 OR p_langkah > kini + 1 THEN RETURN false; END IF;
  UPDATE pengguna SET mfa_aktif = true, mfa_langkah_terakhir = p_langkah
   WHERE id = app_uid() AND aktif AND mfa_secret_enc IS NOT NULL AND (mfa_langkah_terakhir IS NULL OR mfa_langkah_terakhir < p_langkah);
  RETURN FOUND;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['auth_gagal_ip(text)', 'auth_kredensial(text)', 'auth_catat_percobaan(text,text,boolean)',
    'auth_akun_gagal(uuid,int,int)', 'auth_akun_berhasil()', 'auth_sesi(text,int)', 'auth_hapus_sesi(text)',
    'auth_hash_saya()', 'auth_ganti_password(text)', 'auth_mfa_saya()', 'auth_mfa_secret_baru(text)', 'auth_mfa_konfirmasi(bigint)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO ktu_app', f);
  END LOOP;
END $$;

-- ================================================================== B. peran & persetujuan
ALTER TABLE peran_fungsional ENABLE ROW LEVEL SECURITY;  -- katalog peran: baca saja (tidak ada kebijakan tulis)
CREATE POLICY peran_fungsional_lihat ON peran_fungsional FOR SELECT TO ktu_app USING (app_peran() IS NOT NULL);

ALTER TABLE pengguna_peran ENABLE ROW LEVEL SECURITY;
CREATE POLICY pengguna_peran_lihat ON pengguna_peran FOR SELECT TO ktu_app USING (pengguna_id = app_uid() OR app_izin('akun.kelola'));
CREATE POLICY pengguna_peran_tambah ON pengguna_peran FOR INSERT TO ktu_app
  WITH CHECK (app_izin('akun.kelola') AND dibuat_oleh = app_uid() AND pengguna_id <> app_uid());
CREATE POLICY pengguna_peran_hapus ON pengguna_peran FOR DELETE TO ktu_app USING (app_izin('akun.kelola'));

ALTER TABLE penugasan_persetujuan ENABLE ROW LEVEL SECURITY;
CREATE POLICY penugasan_lihat ON penugasan_persetujuan FOR SELECT TO ktu_app USING (pengguna_id = app_uid() OR app_izin('akun.kelola'));
-- Tidak seorang pun boleh menugaskan dirinya sendiri (arsitektur §8.1.3), kini juga di database.
CREATE POLICY penugasan_tambah ON penugasan_persetujuan FOR INSERT TO ktu_app
  WITH CHECK (app_izin('akun.kelola') AND dibuat_oleh = app_uid() AND pengguna_id <> app_uid());
CREATE POLICY penugasan_hapus ON penugasan_persetujuan FOR DELETE TO ktu_app USING (app_izin('akun.kelola'));

-- Jejak persetujuan: tetap (tanpa UPDATE/DELETE sejak 002). Hanya bisa dicatat atas nama diri sendiri.
ALTER TABLE persetujuan ENABLE ROW LEVEL SECURITY;
CREATE POLICY persetujuan_lihat ON persetujuan FOR SELECT TO ktu_app USING (app_pimpinan() OR oleh = app_uid());
CREATE POLICY persetujuan_tambah ON persetujuan FOR INSERT TO ktu_app WITH CHECK (oleh = app_uid() AND app_peran() IS NOT NULL);

-- ================================================================== C. data induk (L1/L2)
-- Dibaca semua pengguna yang sudah teridentifikasi (formulir & tampilan di semua modul); ditulis pengelola data induk.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['barang','barang_kode_lama','site','gudang','satuan','kategori'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO ktu_app USING (app_peran() IS NOT NULL)', t || '_lihat', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO ktu_app WITH CHECK (app_izin(''master.kelola''))', t || '_tambah', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE TO ktu_app USING (app_izin(''master.kelola'')) WITH CHECK (app_izin(''master.kelola''))', t || '_ubah', t);
  END LOOP;
END $$;
REVOKE UPDATE ON barang_kode_lama FROM ktu_app;            -- kode lama hanya ditambah

-- ================================================================== D. insentif
ALTER TABLE insentif_periode ENABLE ROW LEVEL SECURITY;
CREATE POLICY insentif_periode_lihat ON insentif_periode FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin('insentif.lihat') OR app_izin('ritase.buat') OR app_izin('konfigurasi.kelola')
  OR app_tugas_ada(ARRAY['KOREKSI_RITASE','TUTUP_PERIODE']));
CREATE POLICY insentif_periode_tambah ON insentif_periode FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND app_izin('konfigurasi.kelola'));
-- Penutupan: hanya penyetuju TUTUP_PERIODE (global) atau Admin; syarat isi tetap dijaga trigger insentif_periode_tutup.
CREATE POLICY insentif_periode_ubah ON insentif_periode FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR app_izin('insentif.lihat') OR app_izin('konfigurasi.kelola') OR app_tugas_ada(ARRAY['TUTUP_PERIODE']))
  WITH CHECK (app_peran() = 'ADMIN' OR app_tugas(ARRAY['TUTUP_PERIODE'], NULL));

ALTER TABLE aturan_versi ENABLE ROW LEVEL SECURITY;
REVOKE UPDATE ON aturan_versi FROM ktu_app;
GRANT UPDATE (status, diputus_oleh, diputus_pada, catatan_putusan) ON aturan_versi TO ktu_app;  -- isi aturan tidak bisa diubah
CREATE POLICY aturan_versi_lihat ON aturan_versi FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin('insentif.lihat') OR app_izin('konfigurasi.kelola') OR app_tugas_ada(ARRAY['ATURAN']));
CREATE POLICY aturan_versi_tambah ON aturan_versi FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND app_izin('konfigurasi.kelola'));
-- Maker-checker di database: pemutus = pengguna saat ini, berwenang, dan bukan pembuat.
CREATE POLICY aturan_versi_putus ON aturan_versi FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR app_izin('insentif.lihat') OR app_izin('konfigurasi.kelola') OR app_tugas_ada(ARRAY['ATURAN']))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid() AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['ATURAN'], NULL)));

-- ================================================================== E. baris & teknis
ALTER TABLE koreksi_stok_baris ENABLE ROW LEVEL SECURITY;
REVOKE UPDATE ON koreksi_stok_baris FROM ktu_app;          -- baris koreksi tetap setelah diajukan
CREATE POLICY koreksi_stok_baris_lihat ON koreksi_stok_baris FOR SELECT TO ktu_app
  USING (EXISTS (SELECT 1 FROM koreksi_stok k WHERE k.id = koreksi_stok_baris.koreksi_id));
CREATE POLICY koreksi_stok_baris_tambah ON koreksi_stok_baris FOR INSERT TO ktu_app WITH CHECK (EXISTS (
  SELECT 1 FROM koreksi_stok k WHERE k.id = koreksi_stok_baris.koreksi_id AND k.status = 'DIAJUKAN' AND k.dibuat_oleh = app_uid()
    AND (app_peran() = 'ADMIN' OR app_izin('koreksi.buat'))));

ALTER TABLE surat_jalan_baris ENABLE ROW LEVEL SECURITY;
REVOKE UPDATE ON surat_jalan_baris FROM ktu_app;
GRANT UPDATE (qty_terima) ON surat_jalan_baris TO ktu_app;  -- satu-satunya perubahan: jumlah diterima di site
CREATE POLICY surat_jalan_baris_lihat ON surat_jalan_baris FOR SELECT TO ktu_app
  USING (EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id));
CREATE POLICY surat_jalan_baris_tambah ON surat_jalan_baris FOR INSERT TO ktu_app WITH CHECK (EXISTS (
  SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id AND sj.status = 'DRAF'
    AND (app_peran() = 'ADMIN' OR (app_izin('sj.buat') AND app_gudang_ok(sj.gudang_asal_id)))));
CREATE POLICY surat_jalan_baris_terima ON surat_jalan_baris FOR UPDATE TO ktu_app
  USING (EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id))
  WITH CHECK (EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id AND sj.status = 'DIKIRIM'
    AND (app_peran() = 'ADMIN' OR (app_izin('sj.terima') AND app_site_ok(sj.site_tujuan_id)))));

-- Penomoran dokumen: dipakai semua pembuat dokumen; tanpa identitas tidak ada akses.
ALTER TABLE nomor_urut ENABLE ROW LEVEL SECURITY;
REVOKE DELETE ON nomor_urut FROM ktu_app;
CREATE POLICY nomor_urut_semua ON nomor_urut FOR ALL TO ktu_app USING (app_peran() IS NOT NULL) WITH CHECK (app_peran() IS NOT NULL);
