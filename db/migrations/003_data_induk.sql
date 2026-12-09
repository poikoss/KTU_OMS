-- Data induk: status aktif untuk satuan & kategori, detail vendor, dan pengaman kode permanen.
-- Data induk tidak pernah dihapus (ktu_app tidak punya hak DELETE); yang tidak dipakai lagi dinonaktifkan,
-- sehingga transaksi lama tetap menunjuk ke catatan yang sama.

ALTER TABLE satuan ADD COLUMN aktif boolean NOT NULL DEFAULT true;
ALTER TABLE satuan ADD COLUMN dibuat_pada timestamptz NOT NULL DEFAULT now();
ALTER TABLE kategori ADD COLUMN aktif boolean NOT NULL DEFAULT true;
ALTER TABLE kategori ADD COLUMN dibuat_pada timestamptz NOT NULL DEFAULT now();

ALTER TABLE vendor ADD COLUMN telepon text;
ALTER TABLE vendor ADD COLUMN email text;
ALTER TABLE vendor ADD COLUMN alamat text;
ALTER TABLE vendor ADD COLUMN catatan text;

-- Nama kategori & vendor unik tanpa membedakan huruf besar/kecil.
ALTER TABLE kategori DROP CONSTRAINT kategori_nama_key;
CREATE UNIQUE INDEX kategori_nama_uniq ON kategori (lower(nama));
CREATE UNIQUE INDEX vendor_nama_uniq ON vendor (lower(nama));

-- Kode data induk permanen: dipakai di dokumen cetak dan riwayat, jadi tidak boleh diubah.
CREATE FUNCTION tolak_ubah_kode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kode IS DISTINCT FROM OLD.kode THEN
    RAISE EXCEPTION 'Kode % bersifat permanen dan tidak boleh diubah', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER site_kode_tetap BEFORE UPDATE ON site FOR EACH ROW EXECUTE FUNCTION tolak_ubah_kode();
CREATE TRIGGER gudang_kode_tetap BEFORE UPDATE ON gudang FOR EACH ROW EXECUTE FUNCTION tolak_ubah_kode();
CREATE TRIGGER satuan_kode_tetap BEFORE UPDATE ON satuan FOR EACH ROW EXECUTE FUNCTION tolak_ubah_kode();
CREATE TRIGGER barang_kode_tetap BEFORE UPDATE ON barang FOR EACH ROW EXECUTE FUNCTION tolak_ubah_kode();
CREATE TRIGGER vendor_kode_tetap BEFORE UPDATE ON vendor FOR EACH ROW EXECUTE FUNCTION tolak_ubah_kode();
