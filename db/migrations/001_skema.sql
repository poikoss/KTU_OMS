-- KTU OMS — skema awal (MVP).
-- Dijalankan sebagai pemilik skema (ktu_owner). Aplikasi memakai akun ktu_app
-- dengan hak terbatas (lihat 002_keamanan.sql).
-- Konvensi: ID internal UUID permanen; nomor dokumen terpisah; dokumen yang
-- sudah dikonfirmasi tidak ditimpa (koreksi lewat dokumen pembatal/pembalik).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- organisasi
CREATE TABLE site (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL UNIQUE,
  nama text NOT NULL,
  aktif boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gudang (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES site(id),
  kode text NOT NULL UNIQUE,
  nama text NOT NULL,
  aktif boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- karyawan
-- Hanya karyawan PT KTU. Tidak ada kolom organisasi karena data IKN tidak
-- pernah disimpan di aplikasi ini.
CREATE TABLE karyawan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor_karyawan text UNIQUE,              -- format resmi TERTUNDA Q-EMP-1
  nama text NOT NULL,
  jabatan text,                            -- master jabatan TERTUNDA Q-EMP-3
  site_id uuid REFERENCES site(id),
  status_kepegawaian text,
  status_aktif text NOT NULL DEFAULT 'AKTIF' CHECK (status_aktif IN ('AKTIF','NONAKTIF')),
  tanggal_masuk date,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- Data pribadi L4: tabel terpisah agar izin benar-benar memisahkan akses.
-- Daftar kolom final TERTUNDA Q-EMP-2 (kolom di bawah = jenis yang ada di workbook).
CREATE TABLE karyawan_pribadi (
  karyawan_id uuid PRIMARY KEY REFERENCES karyawan(id),
  nik text,
  alamat text,
  tempat_lahir text,
  tanggal_lahir date,
  bank text,
  no_rekening text,
  no_bpjs_tk text,
  no_bpjs_kes text,
  diubah_pada timestamptz NOT NULL DEFAULT now(),
  diubah_oleh uuid
);

-- ---------------------------------------------------------------- akun
CREATE TABLE pengguna (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id text NOT NULL UNIQUE CHECK (login_id = lower(login_id) AND login_id ~ '^[a-z0-9._-]{3,40}$'),
  nama_tampil text NOT NULL,
  karyawan_id uuid UNIQUE REFERENCES karyawan(id),
  peran_dasar text NOT NULL CHECK (peran_dasar IN ('ADMIN','MANAJEMEN','KARYAWAN')),
  password_hash text NOT NULL,
  wajib_ganti_password boolean NOT NULL DEFAULT true,
  mfa_secret_enc text,
  mfa_aktif boolean NOT NULL DEFAULT false,
  mfa_langkah_terakhir bigint,
  aktif boolean NOT NULL DEFAULT true,
  gagal_login int NOT NULL DEFAULT 0,
  terkunci_sampai timestamptz,
  terakhir_login timestamptz,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  dibuat_oleh uuid REFERENCES pengguna(id)
);

CREATE TABLE sesi (
  id text PRIMARY KEY,                     -- SHA-256 dari token; token asli hanya di cookie
  pengguna_id uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  kedaluwarsa timestamptz NOT NULL,
  terakhir_aktif timestamptz NOT NULL DEFAULT now(),
  mfa_lolos boolean NOT NULL DEFAULT false,
  ip text,
  user_agent text
);
CREATE INDEX sesi_pengguna_idx ON sesi(pengguna_id);

CREATE TABLE percobaan_login (
  id bigserial PRIMARY KEY,
  login_id text,
  ip text,
  berhasil boolean NOT NULL,
  waktu timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX percobaan_login_ip_idx ON percobaan_login(ip, waktu);

-- Peran fungsional = kumpulan izin, disimpan sebagai data (draf, TERTUNDA Q-ROLE-1).
CREATE TABLE peran_fungsional (
  kode text PRIMARY KEY,
  nama text NOT NULL,
  deskripsi text,
  izin text[] NOT NULL DEFAULT '{}',
  aktif boolean NOT NULL DEFAULT true
);

-- Penugasan peran fungsional ke karyawan, dengan cakupan.
-- gudang_id terisi = satu gudang; site_id terisi = semua gudang di site itu;
-- keduanya kosong = semua lokasi.
CREATE TABLE pengguna_peran (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pengguna_id uuid NOT NULL REFERENCES pengguna(id),
  peran_kode text NOT NULL REFERENCES peran_fungsional(kode),
  site_id uuid REFERENCES site(id),
  gudang_id uuid REFERENCES gudang(id),
  dibuat_oleh uuid REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT (site_id IS NOT NULL AND gudang_id IS NOT NULL))
);
CREATE UNIQUE INDEX pengguna_peran_unik ON pengguna_peran(pengguna_id, peran_kode, coalesce(site_id, '00000000-0000-0000-0000-000000000000'), coalesce(gudang_id, '00000000-0000-0000-0000-000000000000'));

-- Kewenangan setuju/tolak per orang × jenis dokumen × cakupan site.
CREATE TABLE penugasan_persetujuan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pengguna_id uuid NOT NULL REFERENCES pengguna(id),
  jenis_dokumen text NOT NULL,
  site_id uuid REFERENCES site(id),
  dibuat_oleh uuid REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX penugasan_persetujuan_unik ON penugasan_persetujuan(pengguna_id, jenis_dokumen, coalesce(site_id, '00000000-0000-0000-0000-000000000000'));

-- Pengaturan sistem, termasuk keputusan yang masih TERTUNDA.
CREATE TABLE pengaturan (
  kunci text PRIMARY KEY,
  nilai jsonb NOT NULL,
  status text NOT NULL DEFAULT 'SEMENTARA' CHECK (status IN ('DIKONFIRMASI','SEMENTARA')),
  rujukan text,
  keterangan text,
  diubah_oleh uuid REFERENCES pengguna(id),
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- Penomoran dokumen: {PREFIX}-{TAHUN}-{00001}. Format resmi TERTUNDA (Q-DIST-3 dsb.).
CREATE TABLE nomor_urut (
  jenis text NOT NULL,
  tahun int NOT NULL,
  terakhir int NOT NULL DEFAULT 0,
  PRIMARY KEY (jenis, tahun)
);

-- ---------------------------------------------------------------- data induk
CREATE TABLE kategori (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL UNIQUE
);

CREATE TABLE satuan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL UNIQUE,
  nama text NOT NULL
);

-- Master barang TIDAK menyimpan harga transaksi (arsitektur §6.3.1).
CREATE TABLE barang (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL UNIQUE,               -- permanen, dibuat sistem
  nama text NOT NULL,
  part_number text,
  merk text,
  kategori_id uuid REFERENCES kategori(id),
  satuan_id uuid NOT NULL REFERENCES satuan(id),
  posisi_rak text,
  batas_min numeric(14,3),                 -- aturan status stok TERTUNDA Q-INV-4
  batas_rop numeric(14,3),
  batas_max numeric(14,3),
  aktif boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  dibuat_oleh uuid REFERENCES pengguna(id)
);
CREATE INDEX barang_nama_idx ON barang(lower(nama));

-- Pemetaan kode lama (workbook) ke barang. Kode lama tidak dipakai sebagai kunci.
CREATE TABLE barang_kode_lama (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barang_id uuid NOT NULL REFERENCES barang(id),
  kode_lama text NOT NULL,
  sumber text NOT NULL,
  catatan text,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kode_lama, sumber)
);

CREATE TABLE vendor (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL UNIQUE,
  nama text NOT NULL,
  kontak text,
  aktif boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- ledger stok
-- Tidak bisa diubah/dihapus (trigger di bawah). Saldo = jumlah qty (view stok_saldo).
CREATE TABLE stok_mutasi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  jenis text NOT NULL CHECK (jenis IN ('MASUK','KELUAR','PENYESUAIAN','PEMBALIKAN')),
  sumber text NOT NULL CHECK (sumber IN ('MANUAL','PENERIMAAN_PO','RETUR','SURAT_JALAN','KOREKSI')),
  gudang_id uuid NOT NULL REFERENCES gudang(id),
  barang_id uuid NOT NULL REFERENCES barang(id),
  qty numeric(14,3) NOT NULL CHECK (qty <> 0),   -- positif = masuk, negatif = keluar
  tanggal date NOT NULL,
  ref_tipe text,
  ref_id uuid,
  membalik_id uuid UNIQUE REFERENCES stok_mutasi(id),
  pihak text,                                    -- asal/tujuan/pemasok sebagaimana dicatat
  no_dokumen text,                               -- mis. No SJ
  keterangan text,
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CHECK ((jenis = 'MASUK' AND qty > 0) OR (jenis = 'KELUAR' AND qty < 0) OR jenis IN ('PENYESUAIAN','PEMBALIKAN'))
);
CREATE INDEX stok_mutasi_gb_idx ON stok_mutasi(gudang_id, barang_id);
CREATE INDEX stok_mutasi_tgl_idx ON stok_mutasi(tanggal);

CREATE VIEW stok_saldo WITH (security_invoker = true) AS
  SELECT gudang_id, barang_id, sum(qty) AS saldo, max(tanggal) AS terakhir
  FROM stok_mutasi GROUP BY gudang_id, barang_id;

-- Koreksi stok (penyesuaian/opname atau pembalikan): transaksi berisiko tinggi,
-- wajib disetujui orang lain sebelum masuk ledger.
CREATE TABLE koreksi_stok (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  tipe text NOT NULL CHECK (tipe IN ('PENYESUAIAN','PEMBALIKAN')),
  gudang_id uuid NOT NULL REFERENCES gudang(id),
  tanggal date NOT NULL,
  alasan text NOT NULL,
  mutasi_asal_id uuid REFERENCES stok_mutasi(id),
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK','DIBATALKAN')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text,
  CHECK (tipe <> 'PEMBALIKAN' OR mutasi_asal_id IS NOT NULL)
);
CREATE TABLE koreksi_stok_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  koreksi_id uuid NOT NULL REFERENCES koreksi_stok(id),
  barang_id uuid NOT NULL REFERENCES barang(id),
  qty numeric(14,3) NOT NULL CHECK (qty <> 0),
  keterangan text
);

-- ---------------------------------------------------------------- pembelian
CREATE TABLE pr (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  site_id uuid NOT NULL REFERENCES site(id),
  tanggal date NOT NULL,
  keperluan text,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK','DIBATALKAN')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text
);
CREATE TABLE pr_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_id uuid NOT NULL REFERENCES pr(id),
  barang_id uuid REFERENCES barang(id),
  deskripsi text NOT NULL,
  part_number text,
  satuan text NOT NULL,
  qty numeric(14,3) NOT NULL CHECK (qty > 0),
  keterangan text
);

-- Lapis 1: penawaran vendor (fitur TERTUNDA Q-PO-8; dicatat apa adanya).
CREATE TABLE penawaran (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  vendor_id uuid NOT NULL REFERENCES vendor(id),
  nomor_vendor text,
  tanggal date NOT NULL,
  berlaku_sampai date,
  pr_id uuid REFERENCES pr(id),
  catatan text,
  total_tertulis numeric(16,2),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE penawaran_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  penawaran_id uuid NOT NULL REFERENCES penawaran(id),
  barang_id uuid REFERENCES barang(id),
  deskripsi text NOT NULL,
  part_number text,
  satuan text NOT NULL,
  qty numeric(14,3) NOT NULL CHECK (qty > 0),
  harga_satuan numeric(16,2) NOT NULL CHECK (harga_satuan >= 0),
  diskon_bentuk text CHECK (diskon_bentuk IN ('PERSEN','NOMINAL')),
  diskon_nilai numeric(16,4) NOT NULL DEFAULT 0,
  diskon_rupiah numeric(16,2) NOT NULL DEFAULT 0,
  subtotal numeric(16,2) NOT NULL
);

-- Lapis 2: PO. Baris PO punya identitas tetap; qty/harga hidup di revisi.
CREATE TABLE po (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  vendor_id uuid NOT NULL REFERENCES vendor(id),
  site_tujuan_id uuid NOT NULL REFERENCES site(id),
  gudang_tujuan_id uuid REFERENCES gudang(id),
  pr_id uuid REFERENCES pr(id),
  penawaran_id uuid REFERENCES penawaran(id),
  tanggal date NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','TERBIT','DITOLAK','DIBATALKAN','DITUTUP')),
  revisi_berlaku int,                       -- revisi disetujui terakhir; NULL = belum terbit
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  alasan_tutup text,
  ditutup_oleh uuid REFERENCES pengguna(id),
  ditutup_pada timestamptz
);
CREATE TABLE po_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES po(id),
  urutan int NOT NULL,
  barang_id uuid REFERENCES barang(id),
  deskripsi text NOT NULL,                  -- snapshot saat dibuat
  part_number text,
  satuan text NOT NULL,
  bukan_barang_stok boolean NOT NULL DEFAULT false,
  UNIQUE (po_id, urutan)
);
CREATE TABLE po_revisi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES po(id),
  revisi_no int NOT NULL,
  alasan text,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  diskon_dokumen numeric(16,2) NOT NULL DEFAULT 0,
  ppn_nilai numeric(16,2) NOT NULL DEFAULT 0,      -- diisi sesuai dokumen; aturan pajak TERTUNDA Q-PO-3
  ppn_keterangan text,
  biaya_tambahan numeric(16,2) NOT NULL DEFAULT 0,
  biaya_keterangan text,
  total_hitung numeric(16,2) NOT NULL,
  total_tertulis numeric(16,2),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text,
  UNIQUE (po_id, revisi_no),
  CHECK (revisi_no = 0 OR alasan IS NOT NULL)
);
CREATE TABLE po_baris_revisi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_revisi_id uuid NOT NULL REFERENCES po_revisi(id),
  po_baris_id uuid NOT NULL REFERENCES po_baris(id),
  qty numeric(14,3) NOT NULL CHECK (qty >= 0),
  harga_satuan numeric(16,2) NOT NULL CHECK (harga_satuan >= 0),
  diskon_bentuk text CHECK (diskon_bentuk IN ('PERSEN','NOMINAL')),
  diskon_nilai numeric(16,4) NOT NULL DEFAULT 0,
  diskon_rupiah numeric(16,2) NOT NULL DEFAULT 0,
  subtotal numeric(16,2) NOT NULL,
  UNIQUE (po_revisi_id, po_baris_id)
);

-- Lapis 3: penerimaan barang (bisa banyak per PO).
CREATE TABLE penerimaan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  po_id uuid NOT NULL REFERENCES po(id),
  gudang_id uuid NOT NULL REFERENCES gudang(id),
  tanggal date NOT NULL,
  no_sj_vendor text,
  catatan text,
  masuk_stok boolean NOT NULL,             -- salinan pengaturan saat itu (TERTUNDA Q-PO-5)
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE penerimaan_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  penerimaan_id uuid NOT NULL REFERENCES penerimaan(id),
  po_baris_id uuid NOT NULL REFERENCES po_baris(id),
  po_revisi_no int NOT NULL,
  qty_sj_vendor numeric(14,3),
  qty_datang numeric(14,3) NOT NULL CHECK (qty_datang >= 0),
  qty_baik numeric(14,3) NOT NULL CHECK (qty_baik >= 0),
  qty_ditolak numeric(14,3) NOT NULL CHECK (qty_ditolak >= 0),
  alasan_tolak text,
  catatan_kondisi text,
  tanda_selisih text,                        -- mis. 'KELEBIHAN_KIRIM', 'KURANG_DARI_SJ'
  CHECK (qty_datang = qty_baik + qty_ditolak),
  CHECK (qty_ditolak = 0 OR alasan_tolak IS NOT NULL)
);

CREATE TABLE retur (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  penerimaan_id uuid NOT NULL REFERENCES penerimaan(id),
  po_id uuid NOT NULL REFERENCES po(id),
  tanggal date NOT NULL,
  alasan text NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text
);
CREATE TABLE retur_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  retur_id uuid NOT NULL REFERENCES retur(id),
  penerimaan_baris_id uuid NOT NULL REFERENCES penerimaan_baris(id),
  po_baris_id uuid NOT NULL REFERENCES po_baris(id),
  qty numeric(14,3) NOT NULL CHECK (qty > 0)
);

-- Lapis 4: faktur vendor (bisa banyak per PO). Pencatatan di aplikasi ini TERTUNDA Q-ARCH-7.
CREATE TABLE faktur (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  po_id uuid NOT NULL REFERENCES po(id),
  vendor_id uuid NOT NULL REFERENCES vendor(id),
  nomor_faktur_vendor text NOT NULL,
  tanggal_faktur date NOT NULL,
  diskon_dokumen numeric(16,2) NOT NULL DEFAULT 0,
  ppn_nilai numeric(16,2) NOT NULL DEFAULT 0,
  biaya_tambahan numeric(16,2) NOT NULL DEFAULT 0,
  biaya_keterangan text,
  total_hitung numeric(16,2) NOT NULL,
  total_tertulis numeric(16,2),
  kemungkinan_ganda boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text
);
CREATE TABLE faktur_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  faktur_id uuid NOT NULL REFERENCES faktur(id),
  po_baris_id uuid NOT NULL REFERENCES po_baris(id),
  qty numeric(14,3) NOT NULL CHECK (qty > 0),
  harga_satuan numeric(16,2) NOT NULL CHECK (harga_satuan >= 0),
  diskon_bentuk text CHECK (diskon_bentuk IN ('PERSEN','NOMINAL')),
  diskon_nilai numeric(16,4) NOT NULL DEFAULT 0,
  diskon_rupiah numeric(16,2) NOT NULL DEFAULT 0,
  subtotal numeric(16,2) NOT NULL,
  harga_po numeric(16,2),                     -- harga di revisi PO yang berlaku saat dicatat
  tanda_selisih text                          -- 'HARGA_BEDA', 'QTY_MELEBIHI_DITERIMA'
);

CREATE TABLE nota (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  faktur_id uuid NOT NULL REFERENCES faktur(id),
  jenis text NOT NULL CHECK (jenis IN ('KREDIT','DEBIT')),
  nomor_vendor text,
  tanggal date NOT NULL,
  alasan text NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text
);
CREATE TABLE nota_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nota_id uuid NOT NULL REFERENCES nota(id),
  faktur_baris_id uuid NOT NULL REFERENCES faktur_baris(id),
  retur_baris_id uuid REFERENCES retur_baris(id),
  qty numeric(14,3) NOT NULL DEFAULT 0,
  nilai numeric(16,2) NOT NULL CHECK (nilai > 0)
);

-- ---------------------------------------------------------------- distribusi
CREATE TABLE surat_jalan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  tanggal date NOT NULL,
  gudang_asal_id uuid NOT NULL REFERENCES gudang(id),
  site_tujuan_id uuid NOT NULL REFERENCES site(id),
  tujuan_keterangan text,
  penerima_nama text,
  kendaraan text,
  driver_karyawan_id uuid REFERENCES karyawan(id),
  driver_nama text,
  status text NOT NULL DEFAULT 'DRAF' CHECK (status IN ('DRAF','DIKIRIM','DITERIMA','DIBATALKAN')),
  catatan text,
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  dikirim_oleh uuid REFERENCES pengguna(id),
  dikirim_pada timestamptz,
  diterima_oleh uuid REFERENCES pengguna(id),
  diterima_pada timestamptz,
  catatan_terima text,
  dibatalkan_oleh uuid REFERENCES pengguna(id),
  alasan_batal text
);
CREATE TABLE surat_jalan_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  surat_jalan_id uuid NOT NULL REFERENCES surat_jalan(id),
  barang_id uuid NOT NULL REFERENCES barang(id),
  qty_kirim numeric(14,3) NOT NULL CHECK (qty_kirim > 0),
  qty_terima numeric(14,3),
  no_koli text,
  keterangan text
);

-- ---------------------------------------------------------------- insentif (struktur)
-- Perhitungan TIDAK aktif sampai KTU mengonfirmasi tarif, target, rumus, identitas driver.
CREATE TABLE insentif_periode (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL UNIQUE,
  mulai date NOT NULL,
  selesai date NOT NULL,
  status text NOT NULL DEFAULT 'PERSIAPAN' CHECK (status IN ('PERSIAPAN')),
  dibuat_oleh uuid REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CHECK (selesai >= mulai)
);
CREATE TABLE ritase (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal date NOT NULL,
  site_id uuid NOT NULL REFERENCES site(id),
  driver_karyawan_id uuid REFERENCES karyawan(id),
  unit text NOT NULL,
  jumlah_rit int NOT NULL CHECK (jumlah_rit >= 0),
  jam_kerja numeric(5,2),
  catatan text,
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Versi aturan bisnis (tarif, dsb.). Tidak berlaku surut; disetujui orang lain.
CREATE TABLE aturan_versi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_aturan text NOT NULL,
  versi int NOT NULL,
  cakupan text NOT NULL DEFAULT 'SEMUA',
  nilai jsonb NOT NULL,
  berlaku_mulai date NOT NULL,
  berlaku_sampai date,
  alasan text NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text,
  UNIQUE (kode_aturan, versi)
);

-- ---------------------------------------------------------------- jejak persetujuan & audit
CREATE TABLE persetujuan (
  id bigserial PRIMARY KEY,
  jenis_dokumen text NOT NULL,
  dokumen_id uuid NOT NULL,
  aksi text NOT NULL CHECK (aksi IN ('AJUKAN','SETUJUI','TOLAK','BATALKAN','TUTUP')),
  oleh uuid NOT NULL REFERENCES pengguna(id),
  alasan text,
  waktu timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX persetujuan_dok_idx ON persetujuan(jenis_dokumen, dokumen_id);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  waktu timestamptz NOT NULL DEFAULT now(),
  pengguna_id uuid,
  login_id text,
  aksi text NOT NULL,
  entitas text,
  entitas_id text,
  hasil text NOT NULL CHECK (hasil IN ('BERHASIL','DITOLAK','GAGAL')),
  sebelum jsonb,
  sesudah jsonb,
  alasan text,
  ip text,
  user_agent text
);
CREATE INDEX audit_log_waktu_idx ON audit_log(waktu DESC);
CREATE INDEX audit_log_entitas_idx ON audit_log(entitas, entitas_id);

-- Catatan yang tidak boleh diubah atau dihapus oleh siapa pun lewat aplikasi.
CREATE FUNCTION tolak_ubah() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Catatan di % tidak boleh diubah atau dihapus', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER audit_log_tetap BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER audit_log_tetap_trunc BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER stok_mutasi_tetap BEFORE UPDATE OR DELETE ON stok_mutasi FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER stok_mutasi_tetap_trunc BEFORE TRUNCATE ON stok_mutasi FOR EACH STATEMENT EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER persetujuan_tetap BEFORE UPDATE OR DELETE ON persetujuan FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER persetujuan_tetap_trunc BEFORE TRUNCATE ON persetujuan FOR EACH STATEMENT EXECUTE FUNCTION tolak_ubah();

-- Baris dokumen pembelian yang sudah dicatat tidak boleh diubah (snapshot nilai).
CREATE TRIGGER po_baris_revisi_tetap BEFORE UPDATE OR DELETE ON po_baris_revisi FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER penerimaan_baris_tetap BEFORE UPDATE OR DELETE ON penerimaan_baris FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER faktur_baris_tetap BEFORE UPDATE OR DELETE ON faktur_baris FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER retur_baris_tetap BEFORE UPDATE OR DELETE ON retur_baris FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
CREATE TRIGGER nota_baris_tetap BEFORE UPDATE OR DELETE ON nota_baris FOR EACH ROW EXECUTE FUNCTION tolak_ubah();
