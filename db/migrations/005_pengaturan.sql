-- Halaman Pengaturan Admin.
-- 1) Setiap pengaturan yang diubah harus menyebut dasar keputusan KTU (memo/notulen/nomor surat).
-- 2) Lapis kedua di database: hanya Admin yang boleh mengubah pengaturan sistem; arahan manajemen
--    boleh diubah pemegang izin arahan. Tidak ada kebijakan INSERT/DELETE → aplikasi tidak bisa
--    membuat pengaturan baru atau menghapusnya (pengaturan baru hanya lewat migrasi).
ALTER TABLE pengaturan ADD COLUMN rujukan_keputusan text;
ALTER TABLE pengaturan ADD CONSTRAINT pengaturan_keputusan_wajib
  CHECK (status <> 'DIKONFIRMASI' OR nullif(btrim(rujukan_keputusan), '') IS NOT NULL);

ALTER TABLE pengaturan ENABLE ROW LEVEL SECURITY;
CREATE POLICY pengaturan_baca ON pengaturan FOR SELECT TO ktu_app USING (true);
CREATE POLICY pengaturan_ubah ON pengaturan FOR UPDATE TO ktu_app
  USING (app_peran() = 'ADMIN' OR (kunci = 'arahan_manajemen' AND (app_peran() = 'MANAJEMEN' OR app_izin('arahan.kelola'))))
  WITH CHECK (diubah_oleh = app_uid()
    AND (app_peran() = 'ADMIN' OR (kunci = 'arahan_manajemen' AND (app_peran() = 'MANAJEMEN' OR app_izin('arahan.kelola')))));
