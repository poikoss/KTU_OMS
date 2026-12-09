-- Proteksi kirim ganda formulir. Setiap tampilan formulir membawa token acak; token diklaim di
-- transaksi yang sama dengan aksinya. Kiriman kedua dengan token yang sama ditolak; bila aksi
-- pertama gagal, transaksinya batal dan token belum terpakai sehingga boleh dicoba lagi.
-- Hanya berisi token, pemilik, dan waktu: tidak ada isi formulir.
CREATE TABLE kunci_aksi (
  kunci uuid PRIMARY KEY,
  pengguna_id uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON kunci_aksi TO ktu_app;
ALTER TABLE kunci_aksi ENABLE ROW LEVEL SECURITY;
CREATE POLICY kunci_aksi_sendiri ON kunci_aksi FOR ALL TO ktu_app
  USING (pengguna_id = app_uid()) WITH CHECK (pengguna_id = app_uid());
