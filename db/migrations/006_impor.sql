-- Impor data induk dari Excel/CSV lewat staging dan karantina.
-- Unggahan TIDAK menyentuh tabel operasional: file asli + baris mentah disimpan di sini, divalidasi,
-- lalu hanya baris valid yang diterapkan saat Admin mengonfirmasi (lewat layanan Data Induk yang sama).
CREATE TABLE impor_batch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  jenis text NOT NULL CHECK (jenis IN ('barang','site','gudang','satuan','kategori','vendor')),
  nama_file text NOT NULL,
  format text NOT NULL CHECK (format IN ('XLSX','CSV')),
  ukuran int NOT NULL CHECK (ukuran > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  file_asli bytea NOT NULL,                       -- disimpan apa adanya, tidak pernah diubah
  lembar text,                                    -- nama sheet yang dibaca (XLSX)
  status text NOT NULL DEFAULT 'TERVALIDASI' CHECK (status IN ('TERVALIDASI','DIIMPOR','GAGAL','DIBATALKAN')),
  jumlah_baris int NOT NULL,
  jumlah_valid int NOT NULL,
  jumlah_karantina int NOT NULL,
  jumlah_berhasil int NOT NULL DEFAULT 0,
  jumlah_gagal int NOT NULL DEFAULT 0,
  catatan_hasil text,
  diunggah_oleh uuid NOT NULL REFERENCES pengguna(id),
  diunggah_pada timestamptz NOT NULL DEFAULT now(),
  diproses_oleh uuid REFERENCES pengguna(id),
  diproses_pada timestamptz,
  CHECK (jumlah_baris = jumlah_valid + jumlah_karantina)
);
CREATE INDEX impor_batch_waktu_idx ON impor_batch (diunggah_pada DESC);
CREATE INDEX impor_batch_sha_idx ON impor_batch (jenis, sha256);

CREATE TABLE impor_baris (
  id bigserial PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES impor_batch(id),
  nomor_baris int NOT NULL,                       -- nomor baris di file (header = 1)
  mentah jsonb NOT NULL,                          -- isi sel apa adanya, per judul kolom
  data jsonb,                                     -- nilai yang sudah dirapikan (hanya baris valid)
  status text NOT NULL CHECK (status IN ('VALID','KARANTINA','BERHASIL','GAGAL')),
  kesalahan text[] NOT NULL DEFAULT '{}',
  hasil_id uuid,                                  -- id data induk yang dibuat
  hasil_ref text,                                 -- kode/nama yang dibuat, untuk ditampilkan
  UNIQUE (batch_id, nomor_baris),
  CHECK ((status = 'KARANTINA') = (cardinality(kesalahan) > 0) OR status = 'GAGAL')
);
CREATE INDEX impor_baris_status_idx ON impor_baris (batch_id, status, nomor_baris);

-- File asli, isi mentah, dan identitas pengunggah tidak boleh diubah setelah tersimpan.
CREATE FUNCTION impor_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'impor_batch' THEN
    IF NEW.file_asli IS DISTINCT FROM OLD.file_asli OR NEW.sha256 IS DISTINCT FROM OLD.sha256
       OR NEW.nama_file IS DISTINCT FROM OLD.nama_file OR NEW.jenis IS DISTINCT FROM OLD.jenis
       OR NEW.nomor IS DISTINCT FROM OLD.nomor OR NEW.diunggah_oleh IS DISTINCT FROM OLD.diunggah_oleh
       OR NEW.diunggah_pada IS DISTINCT FROM OLD.diunggah_pada THEN
      RAISE EXCEPTION 'File asli dan identitas batch impor bersifat permanen';
    END IF;
    IF OLD.status <> 'TERVALIDASI' THEN
      RAISE EXCEPTION 'Batch impor % sudah selesai diproses', OLD.nomor;
    END IF;
  ELSE
    IF NEW.mentah IS DISTINCT FROM OLD.mentah OR NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.nomor_baris IS DISTINCT FROM OLD.nomor_baris THEN
      RAISE EXCEPTION 'Isi mentah baris impor bersifat permanen';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER impor_batch_tetap BEFORE UPDATE ON impor_batch FOR EACH ROW EXECUTE FUNCTION impor_tetap();
CREATE TRIGGER impor_baris_tetap BEFORE UPDATE ON impor_baris FOR EACH ROW EXECUTE FUNCTION impor_tetap();

-- Hak akses: tambah, baca, ubah status. Tidak ada DELETE (riwayat impor tidak bisa dihapus).
GRANT SELECT, INSERT, UPDATE ON impor_batch, impor_baris TO ktu_app;
GRANT USAGE, SELECT ON SEQUENCE impor_baris_id_seq TO ktu_app;

-- Lapis kedua: hanya Admin yang dapat melihat atau mengubah staging impor.
ALTER TABLE impor_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE impor_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY impor_batch_admin ON impor_batch FOR ALL TO ktu_app
  USING (app_peran() = 'ADMIN') WITH CHECK (app_peran() = 'ADMIN' AND diunggah_oleh IS NOT NULL);
CREATE POLICY impor_baris_admin ON impor_baris FOR ALL TO ktu_app
  USING (app_peran() = 'ADMIN') WITH CHECK (app_peran() = 'ADMIN');
