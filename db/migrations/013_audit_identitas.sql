-- Temuan regresi penuh (9 Des 2026): kebijakan INSERT audit_log sebelumnya WITH CHECK (true), sehingga
-- akun aplikasi yang sedang bertindak atas nama pengguna A bisa menulis catatan audit atas nama pengguna B.
-- Sekarang: bila transaksi membawa identitas (app.user_id), catatan audit harus atas nama identitas itu.
-- Tanpa identitas (proses masuk/MFA sebelum sesi ada, pekerja latar) tetap boleh, sesuai alur yang ada.
DROP POLICY audit_log_tambah ON audit_log;
CREATE POLICY audit_log_tambah ON audit_log FOR INSERT TO ktu_app
  WITH CHECK (app_uid() IS NULL OR pengguna_id IS NOT DISTINCT FROM app_uid());
