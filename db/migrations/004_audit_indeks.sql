-- Indeks untuk halaman Jejak Audit. Tidak mengubah isi catatan audit.
-- Pola kueri: urut id terbaru, disaring per pengguna atau per modul (awalan aksi, mis. 'barang.%').
CREATE INDEX audit_log_pengguna_idx ON audit_log (pengguna_id, id DESC);
CREATE INDEX audit_log_aksi_idx ON audit_log (aksi text_pattern_ops, id DESC);
