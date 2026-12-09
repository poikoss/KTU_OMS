-- Pembersihan berkala token kirim-sekali formulir (kunci_aksi, migration 007).
-- Token hanya berguna selama satu kiriman dan kemungkinan kirim ulangnya (menit), jadi disimpan 7 hari.
-- Akun aplikasi tetap TIDAK punya hak DELETE: ia hanya boleh memanggil fungsi ini, yang berjalan
-- sebagai pemilik skema dan hanya menghapus token berumur > 7 hari. Batas umur ditetapkan di sini
-- (bukan parameter) agar pemanggil tidak bisa menghapus token yang masih berlaku.
CREATE INDEX kunci_aksi_waktu_idx ON kunci_aksi (dibuat_pada);

CREATE FUNCTION bersihkan_kunci_aksi() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  -- Bila pembersihan lain sedang berjalan, lewati saja (tidak menunggu).
  IF NOT pg_try_advisory_xact_lock(hashtext('bersihkan_kunci_aksi')) THEN
    RETURN 0;
  END IF;
  -- Per putaran paling banyak 10.000 baris agar transaksi tetap singkat.
  DELETE FROM kunci_aksi WHERE kunci IN (
    SELECT kunci FROM kunci_aksi WHERE dibuat_pada < now() - interval '7 days'
    ORDER BY dibuat_pada LIMIT 10000);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    INSERT INTO audit_log (aksi, entitas, hasil, sesudah, alasan)
    VALUES ('sistem.bersih_kunci_aksi', 'kunci_aksi', 'BERHASIL',
            jsonb_build_object('jumlah', n, 'batas_umur_hari', 7),
            'Pembersihan berkala token kirim-sekali formulir yang sudah kedaluwarsa');
  END IF;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION bersihkan_kunci_aksi() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bersihkan_kunci_aksi() TO ktu_app;
