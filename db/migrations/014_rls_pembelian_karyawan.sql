-- R1 (regresi penuh 9 Des 2026): RLS lapis kedua untuk tabel pembelian, vendor, dan karyawan.
-- Arsitektur §8/§8.1: akun aplikasi membaca/menulis tabel operasional LEWAT RLS. Sebelumnya tabel-tabel ini
-- hanya dijaga lapis aplikasi. Kebijakan di sini menyalin aturan lapis aplikasi (izin + cakupan site,
-- penugasan persetujuan, pembuat dokumen) sehingga pengguna yang sah tidak mengalami perubahan perilaku.
-- Prinsip:
--   * SELECT & UPDATE memakai predikat visibilitas yang sama (FOR UPDATE tunduk pada kebijakan UPDATE).
--   * INSERT mewajibkan izin "buat" yang sesuai dan pembuat = pengguna saat ini.
--   * Tabel baris (anak) mengikuti dokumen induknya.
--   * Hitungan integritas data induk lintas site memakai fungsi SECURITY DEFINER (bukan baris yang terlihat).

-- ------------------------------------------------------------------ fungsi bantu
-- Apakah pengguna saat ini ditugaskan memutus salah satu jenis dokumen ini untuk site s (atau semua site)?
CREATE FUNCTION app_tugas(p_jenis text[], s uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_peran() IS NOT NULL AND EXISTS (
    SELECT 1 FROM penugasan_persetujuan t
    WHERE t.pengguna_id = app_uid() AND t.jenis_dokumen = ANY (p_jenis) AND (t.site_id IS NULL OR t.site_id = s))
$$;
REVOKE ALL ON FUNCTION app_tugas(text[], uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_tugas(text[], uuid) TO ktu_app;

CREATE FUNCTION app_pimpinan() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(app_peran() IN ('ADMIN','MANAJEMEN'), false)
$$;
GRANT EXECUTE ON FUNCTION app_pimpinan() TO ktu_app;

-- ------------------------------------------------------------------ PR
ALTER TABLE pr ENABLE ROW LEVEL SECURITY;
CREATE POLICY pr_lihat ON pr FOR SELECT TO ktu_app USING (
  app_pimpinan() OR dibuat_oleh = app_uid()
  OR (app_izin('pr.lihat') AND app_site_ok(site_id)) OR app_tugas(ARRAY['PR'], site_id));
CREATE POLICY pr_ubah ON pr FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid() OR (app_izin('pr.lihat') AND app_site_ok(site_id)) OR app_tugas(ARRAY['PR'], site_id))
  WITH CHECK (app_pimpinan() OR dibuat_oleh = app_uid() OR (app_izin('pr.lihat') AND app_site_ok(site_id)) OR app_tugas(ARRAY['PR'], site_id));
CREATE POLICY pr_tambah ON pr FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR (app_izin('pr.buat') AND app_site_ok(site_id))));

ALTER TABLE pr_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY pr_baris_semua ON pr_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM pr WHERE pr.id = pr_baris.pr_id))
  WITH CHECK (EXISTS (SELECT 1 FROM pr WHERE pr.id = pr_baris.pr_id));

-- ------------------------------------------------------------------ PO (+ revisi & baris)
-- Terlihat oleh: pimpinan, pembuat, pemegang po.lihat di site tujuan, penerima di gudang tujuan,
-- dan penyetuju yang ditugaskan untuk PO/retur/faktur/nota di site tujuan.
CREATE FUNCTION po_terlihat(p_site uuid, p_gudang uuid, p_pembuat uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app_pimpinan() OR p_pembuat = app_uid()
      OR (app_izin('po.lihat') AND app_site_ok(p_site))
      OR (p_gudang IS NOT NULL AND app_izin('penerimaan.buat') AND app_gudang_ok(p_gudang))
      OR app_tugas(ARRAY['PO','RETUR','FAKTUR','NOTA'], p_site)
$$;
GRANT EXECUTE ON FUNCTION po_terlihat(uuid, uuid, uuid) TO ktu_app;

ALTER TABLE po ENABLE ROW LEVEL SECURITY;
CREATE POLICY po_lihat ON po FOR SELECT TO ktu_app USING (po_terlihat(site_tujuan_id, gudang_tujuan_id, dibuat_oleh));
CREATE POLICY po_ubah ON po FOR UPDATE TO ktu_app
  USING (po_terlihat(site_tujuan_id, gudang_tujuan_id, dibuat_oleh)) WITH CHECK (po_terlihat(site_tujuan_id, gudang_tujuan_id, dibuat_oleh));
CREATE POLICY po_tambah ON po FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR (app_izin('po.buat') AND app_site_ok(site_tujuan_id))));

ALTER TABLE po_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY po_baris_semua ON po_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM po WHERE po.id = po_baris.po_id)) WITH CHECK (EXISTS (SELECT 1 FROM po WHERE po.id = po_baris.po_id));

ALTER TABLE po_revisi ENABLE ROW LEVEL SECURITY;
CREATE POLICY po_revisi_lihat ON po_revisi FOR SELECT TO ktu_app USING (EXISTS (SELECT 1 FROM po WHERE po.id = po_revisi.po_id));
CREATE POLICY po_revisi_ubah ON po_revisi FOR UPDATE TO ktu_app
  USING (EXISTS (SELECT 1 FROM po WHERE po.id = po_revisi.po_id)) WITH CHECK (EXISTS (SELECT 1 FROM po WHERE po.id = po_revisi.po_id));
CREATE POLICY po_revisi_tambah ON po_revisi FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR app_izin('po.buat')) AND EXISTS (SELECT 1 FROM po WHERE po.id = po_revisi.po_id));

ALTER TABLE po_baris_revisi ENABLE ROW LEVEL SECURITY;
CREATE POLICY po_baris_revisi_semua ON po_baris_revisi FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM po_revisi r WHERE r.id = po_baris_revisi.po_revisi_id))
  WITH CHECK (EXISTS (SELECT 1 FROM po_revisi r WHERE r.id = po_baris_revisi.po_revisi_id));

-- ------------------------------------------------------------------ penawaran (L3)
ALTER TABLE penawaran ENABLE ROW LEVEL SECURITY;
CREATE POLICY penawaran_lihat ON penawaran FOR SELECT TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid() OR app_izin('po.lihat') OR app_izin('po.buat'));
CREATE POLICY penawaran_ubah ON penawaran FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid() OR app_izin('po.buat')) WITH CHECK (app_pimpinan() OR dibuat_oleh = app_uid() OR app_izin('po.buat'));
CREATE POLICY penawaran_tambah ON penawaran FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR app_izin('po.buat')));

ALTER TABLE penawaran_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY penawaran_baris_semua ON penawaran_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM penawaran p WHERE p.id = penawaran_baris.penawaran_id))
  WITH CHECK (EXISTS (SELECT 1 FROM penawaran p WHERE p.id = penawaran_baris.penawaran_id));

-- ------------------------------------------------------------------ penerimaan_baris (induk sudah ber-RLS)
ALTER TABLE penerimaan_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY penerimaan_baris_semua ON penerimaan_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM penerimaan p WHERE p.id = penerimaan_baris.penerimaan_id))
  WITH CHECK (EXISTS (SELECT 1 FROM penerimaan p WHERE p.id = penerimaan_baris.penerimaan_id));

-- ------------------------------------------------------------------ retur, faktur, nota: mengikuti PO
ALTER TABLE retur ENABLE ROW LEVEL SECURITY;
CREATE POLICY retur_lihat ON retur FOR SELECT TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = retur.po_id));
CREATE POLICY retur_ubah ON retur FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = retur.po_id))
  WITH CHECK (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = retur.po_id));
CREATE POLICY retur_tambah ON retur FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR app_izin('penerimaan.buat')) AND EXISTS (SELECT 1 FROM po WHERE po.id = retur.po_id));

ALTER TABLE retur_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY retur_baris_semua ON retur_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM retur r WHERE r.id = retur_baris.retur_id))
  WITH CHECK (EXISTS (SELECT 1 FROM retur r WHERE r.id = retur_baris.retur_id));

ALTER TABLE faktur ENABLE ROW LEVEL SECURITY;
CREATE POLICY faktur_lihat ON faktur FOR SELECT TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = faktur.po_id));
CREATE POLICY faktur_ubah ON faktur FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = faktur.po_id))
  WITH CHECK (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = faktur.po_id));
CREATE POLICY faktur_tambah ON faktur FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR app_izin('faktur.buat')) AND EXISTS (SELECT 1 FROM po WHERE po.id = faktur.po_id));

ALTER TABLE faktur_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY faktur_baris_semua ON faktur_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM faktur f WHERE f.id = faktur_baris.faktur_id))
  WITH CHECK (EXISTS (SELECT 1 FROM faktur f WHERE f.id = faktur_baris.faktur_id));

ALTER TABLE nota ENABLE ROW LEVEL SECURITY;
CREATE POLICY nota_lihat ON nota FOR SELECT TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM faktur f WHERE f.id = nota.faktur_id));
CREATE POLICY nota_ubah ON nota FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM faktur f WHERE f.id = nota.faktur_id))
  WITH CHECK (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM faktur f WHERE f.id = nota.faktur_id));
CREATE POLICY nota_tambah ON nota FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (app_peran() = 'ADMIN' OR app_izin('faktur.buat')) AND EXISTS (SELECT 1 FROM faktur f WHERE f.id = nota.faktur_id));

ALTER TABLE nota_baris ENABLE ROW LEVEL SECURITY;
CREATE POLICY nota_baris_semua ON nota_baris FOR ALL TO ktu_app
  USING (EXISTS (SELECT 1 FROM nota n WHERE n.id = nota_baris.nota_id))
  WITH CHECK (EXISTS (SELECT 1 FROM nota n WHERE n.id = nota_baris.nota_id));

-- ------------------------------------------------------------------ vendor (L3)
-- Terlihat oleh pemegang vendor.lihat/pengelola vendor, atau bila tercantum di PO/penawaran yang terlihat
-- (daftar & detail PO menampilkan nama vendor).
ALTER TABLE vendor ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_lihat ON vendor FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin('vendor.lihat') OR app_izin('master.kelola') OR app_izin('po.buat')
  OR EXISTS (SELECT 1 FROM po WHERE po.vendor_id = vendor.id)
  OR EXISTS (SELECT 1 FROM penawaran p WHERE p.vendor_id = vendor.id));
CREATE POLICY vendor_ubah ON vendor FOR UPDATE TO ktu_app
  USING (app_peran() = 'ADMIN' OR app_izin('master.kelola') OR app_izin('po.buat'))
  WITH CHECK (app_peran() = 'ADMIN' OR app_izin('master.kelola') OR app_izin('po.buat'));
CREATE POLICY vendor_tambah ON vendor FOR INSERT TO ktu_app
  WITH CHECK (app_peran() = 'ADMIN' OR app_izin('master.kelola') OR app_izin('po.buat'));

-- ------------------------------------------------------------------ karyawan
-- Terlihat oleh pimpinan, HR (karyawan.lihat/kelola), pencatat ritase & surat jalan (memilih driver),
-- driver pada ritase/koreksi/surat jalan yang terlihat, dan karyawan yang terhubung ke akun sendiri.
-- Data pribadi (L4) tetap di karyawan_pribadi dengan RLS sendiri.
ALTER TABLE karyawan ENABLE ROW LEVEL SECURITY;
CREATE POLICY karyawan_lihat ON karyawan FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin('karyawan.lihat') OR app_izin('karyawan.kelola') OR app_izin('ritase.buat') OR app_izin('sj.buat')
  OR id = (SELECT p.karyawan_id FROM pengguna p WHERE p.id = app_uid())
  OR EXISTS (SELECT 1 FROM ritase r WHERE r.driver_karyawan_id = karyawan.id)
  OR EXISTS (SELECT 1 FROM koreksi_ritase x WHERE x.driver_karyawan_id = karyawan.id)
  OR EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.driver_karyawan_id = karyawan.id));
CREATE POLICY karyawan_ubah ON karyawan FOR UPDATE TO ktu_app
  USING (app_peran() = 'ADMIN' OR app_izin('karyawan.kelola')) WITH CHECK (app_peran() = 'ADMIN' OR app_izin('karyawan.kelola'));
CREATE POLICY karyawan_tambah ON karyawan FOR INSERT TO ktu_app
  WITH CHECK (app_peran() = 'ADMIN' OR app_izin('karyawan.kelola'));

-- ------------------------------------------------------------------ hitungan integritas data induk
-- Pemakaian barang/site/gudang/vendor dihitung atas SEMUA baris (bukan yang terlihat pengguna), karena
-- dipakai untuk menolak penonaktifan & penggantian satuan. Hanya mengembalikan angka.
CREATE FUNCTION pemakaian_data_induk(p_jenis text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_peran() IS NULL THEN RAISE EXCEPTION 'Tanpa identitas pengguna' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_jenis = 'barang' THEN RETURN jsonb_build_object(
    'mutasi', (SELECT count(*) FROM stok_mutasi WHERE barang_id = p_id),
    'pr', (SELECT count(*) FROM pr_baris WHERE barang_id = p_id),
    'po', (SELECT count(*) FROM po_baris WHERE barang_id = p_id),
    'penawaran', (SELECT count(*) FROM penawaran_baris WHERE barang_id = p_id),
    'sj', (SELECT count(*) FROM surat_jalan_baris WHERE barang_id = p_id),
    'po_terbuka', (SELECT count(*) FROM po_baris pb JOIN po ON po.id = pb.po_id WHERE pb.barang_id = p_id AND po.status IN ('DIAJUKAN','TERBIT')),
    'sj_terbuka', (SELECT count(*) FROM surat_jalan_baris sb JOIN surat_jalan sj ON sj.id = sb.surat_jalan_id WHERE sb.barang_id = p_id AND sj.status IN ('DRAF','DIKIRIM')),
    'pr_terbuka', (SELECT count(*) FROM pr_baris b JOIN pr ON pr.id = b.pr_id WHERE b.barang_id = p_id AND pr.status = 'DIAJUKAN'),
    'gudang_bersaldo', (SELECT count(*) FROM stok_saldo WHERE barang_id = p_id AND saldo <> 0));
  ELSIF p_jenis = 'site' THEN RETURN jsonb_build_object(
    'gudang_aktif', (SELECT count(*) FROM gudang WHERE site_id = p_id AND aktif),
    'karyawan_aktif', (SELECT count(*) FROM karyawan WHERE site_id = p_id AND status_aktif = 'AKTIF'),
    'pr_terbuka', (SELECT count(*) FROM pr WHERE site_id = p_id AND status = 'DIAJUKAN'),
    'po_terbuka', (SELECT count(*) FROM po WHERE site_tujuan_id = p_id AND status IN ('DIAJUKAN','TERBIT')),
    'sj_terbuka', (SELECT count(*) FROM surat_jalan WHERE site_tujuan_id = p_id AND status IN ('DRAF','DIKIRIM')),
    'dokumen', (SELECT count(*) FROM pr WHERE site_id = p_id) + (SELECT count(*) FROM po WHERE site_tujuan_id = p_id)
               + (SELECT count(*) FROM surat_jalan WHERE site_tujuan_id = p_id));
  ELSIF p_jenis = 'gudang' THEN RETURN jsonb_build_object(
    'posisi_bersaldo', (SELECT count(*) FROM stok_saldo WHERE gudang_id = p_id AND saldo <> 0),
    'mutasi', (SELECT count(*) FROM stok_mutasi WHERE gudang_id = p_id),
    'sj_terbuka', (SELECT count(*) FROM surat_jalan WHERE gudang_asal_id = p_id AND status IN ('DRAF','DIKIRIM')),
    'koreksi_menunggu', (SELECT count(*) FROM koreksi_stok WHERE gudang_id = p_id AND status = 'DIAJUKAN'),
    'po_terbuka', (SELECT count(*) FROM po WHERE gudang_tujuan_id = p_id AND status IN ('DIAJUKAN','TERBIT')),
    'penerimaan', (SELECT count(*) FROM penerimaan WHERE gudang_id = p_id),
    'peran', (SELECT count(*) FROM pengguna_peran WHERE gudang_id = p_id));
  ELSIF p_jenis = 'vendor' THEN RETURN jsonb_build_object(
    'po', (SELECT count(*) FROM po WHERE vendor_id = p_id),
    'po_terbuka', (SELECT count(*) FROM po WHERE vendor_id = p_id AND status IN ('DIAJUKAN','TERBIT')),
    'penawaran', (SELECT count(*) FROM penawaran WHERE vendor_id = p_id));
  END IF;
  RAISE EXCEPTION 'Jenis data induk tidak dikenal: %', p_jenis;
END $$;
REVOKE ALL ON FUNCTION pemakaian_data_induk(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pemakaian_data_induk(text, uuid) TO ktu_app;
