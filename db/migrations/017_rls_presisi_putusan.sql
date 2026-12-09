-- R1 tahap 2c (9 Des 2026), temuan saat menguji 015/016 lewat SQL langsung:
--   H. Izin & lokasi diperiksa TERPISAH (app_izin(x) AND app_site_ok(s)) di pr, po (po_terlihat), ritase,
--      koreksi_ritase, surat_jalan_baris: izin dari penugasan di site A bisa "dipinjam" untuk site B bila pengguna
--      punya peran lain di B. Diganti pemeriksaan izin + lokasi pada penugasan yang sama (app_izin_site/gudang).
--   I. Maker-checker belum ditegakkan database pada pr, po, po_revisi, retur, faktur, nota, koreksi_ritase,
--      penutupan_periode: siapa pun yang melihat dokumen (dan bukan pembuat, untuk ritase/periode) bisa mengubah
--      statusnya lewat SQL. Kini: pemutus = pengguna saat ini, bukan pembuat, dan ditugaskan (atau Admin) untuk
--      site dokumen; kolom yang bisa diubah dibatasi ke kolom keputusan.

-- ================================================================== H. presisi izin + lokasi
CREATE OR REPLACE FUNCTION po_terlihat(p_site uuid, p_gudang uuid, p_pembuat uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app_pimpinan() OR p_pembuat = app_uid()
      OR app_izin_site(ARRAY['po.lihat'], p_site)
      OR (p_gudang IS NOT NULL AND app_izin_gudang(ARRAY['penerimaan.buat'], p_gudang))
      OR app_tugas(ARRAY['PO','RETUR','FAKTUR','NOTA'], p_site)
$$;

DROP POLICY pr_lihat ON pr;
DROP POLICY pr_ubah ON pr;
DROP POLICY pr_tambah ON pr;
CREATE POLICY pr_lihat ON pr FOR SELECT TO ktu_app USING (
  app_pimpinan() OR dibuat_oleh = app_uid() OR app_izin_site(ARRAY['pr.lihat'], site_id) OR app_tugas(ARRAY['PR'], site_id));
CREATE POLICY pr_tambah ON pr FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND status = 'DIAJUKAN' AND app_izin_site(ARRAY['pr.buat'], site_id));

DROP POLICY po_tambah ON po;
CREATE POLICY po_tambah ON po FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND app_izin_site(ARRAY['po.buat'], site_tujuan_id));

DROP POLICY ritase_baca ON ritase;
DROP POLICY ritase_tambah ON ritase;
CREATE POLICY ritase_baca ON ritase FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin_site(ARRAY['insentif.lihat'], site_id));
CREATE POLICY ritase_tambah ON ritase FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND (
    (koreksi_id IS NULL AND menggantikan_id IS NULL AND app_izin_site(ARRAY['ritase.buat'], site_id))
    OR (koreksi_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM koreksi_ritase kr
      WHERE kr.id = ritase.koreksi_id AND kr.jenis = 'UBAH' AND kr.status = 'DISETUJUI' AND kr.diputus_oleh = app_uid()
        AND kr.ritase_id = ritase.menggantikan_id AND kr.site_id = ritase.site_id))));

DROP POLICY koreksi_ritase_baca ON koreksi_ritase;
DROP POLICY koreksi_ritase_tambah ON koreksi_ritase;
CREATE POLICY koreksi_ritase_baca ON koreksi_ritase FOR SELECT TO ktu_app USING (
  app_pimpinan() OR app_izin_site(ARRAY['insentif.lihat'], site_id));
CREATE POLICY koreksi_ritase_tambah ON koreksi_ritase FOR INSERT TO ktu_app WITH CHECK (
  dibuat_oleh = app_uid() AND status = 'DIAJUKAN' AND app_izin_site(ARRAY['ritase.buat'], site_id));

DROP POLICY surat_jalan_baris_tambah ON surat_jalan_baris;
DROP POLICY surat_jalan_baris_terima ON surat_jalan_baris;
CREATE POLICY surat_jalan_baris_tambah ON surat_jalan_baris FOR INSERT TO ktu_app WITH CHECK (EXISTS (
  SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id AND sj.status = 'DRAF'
    AND app_izin_gudang(ARRAY['sj.buat'], sj.gudang_asal_id)));
CREATE POLICY surat_jalan_baris_terima ON surat_jalan_baris FOR UPDATE TO ktu_app
  USING (EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id))
  WITH CHECK (EXISTS (SELECT 1 FROM surat_jalan sj WHERE sj.id = surat_jalan_baris.surat_jalan_id AND sj.status = 'DIKIRIM'
    AND app_izin_site(ARRAY['sj.terima'], sj.site_tujuan_id)));

-- ================================================================== I. maker-checker di database
-- Site tempat sebuah dokumen diputus, dengan aturan yang sama seperti putuskan() di aplikasi. Hanya mengembalikan
-- id site (bukan isi dokumen), sehingga pemeriksaan tidak bergantung pada RLS tabel lain.
CREATE FUNCTION app_site_dokumen(p_jenis text, p_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE p_jenis
    WHEN 'PR' THEN (SELECT site_id FROM pr WHERE id = p_id)
    WHEN 'PO' THEN (SELECT site_tujuan_id FROM po WHERE id = p_id)
    WHEN 'RETUR' THEN (SELECT g.site_id FROM retur r JOIN penerimaan pn ON pn.id = r.penerimaan_id JOIN gudang g ON g.id = pn.gudang_id WHERE r.id = p_id)
    WHEN 'FAKTUR' THEN (SELECT po.site_tujuan_id FROM faktur f JOIN po ON po.id = f.po_id WHERE f.id = p_id)
    WHEN 'NOTA' THEN (SELECT po.site_tujuan_id FROM nota n JOIN faktur f ON f.id = n.faktur_id JOIN po ON po.id = f.po_id WHERE n.id = p_id)
  END
$$;
-- Pembuat PO (pembuat PO tidak boleh memutus revisi PO-nya, sama dengan pelaku di putusRevisiPO).
CREATE FUNCTION app_pembuat_po(p_po uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT dibuat_oleh FROM po WHERE id = p_po
$$;
REVOKE ALL ON FUNCTION app_site_dokumen(text, uuid), app_pembuat_po(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_site_dokumen(text, uuid), app_pembuat_po(uuid) TO ktu_app;

-- Kolom yang bisa diubah: hanya kolom keputusan (isi dokumen tetap seperti saat diajukan).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pr','po_revisi','retur','faktur','nota','koreksi_ritase','penutupan_periode','koreksi_stok'] LOOP
    EXECUTE format('REVOKE UPDATE ON %I FROM ktu_app', t);
    EXECUTE format('GRANT UPDATE (status, diputus_oleh, diputus_pada, catatan_putusan) ON %I TO ktu_app', t);
  END LOOP;
END $$;
REVOKE UPDATE ON po FROM ktu_app;
GRANT UPDATE (status, revisi_berlaku, alasan_tutup, ditutup_oleh, ditutup_pada) ON po TO ktu_app;

CREATE POLICY pr_putus ON pr FOR UPDATE TO ktu_app
  USING (app_pimpinan() OR dibuat_oleh = app_uid() OR app_izin_site(ARRAY['pr.lihat'], site_id) OR app_tugas(ARRAY['PR'], site_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid() AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['PR'], site_id)));

-- PO: terbit/berlaku revisi (penyetuju revisi) dan tutup/batal (penyetuju PO); pembuat PO tidak bisa.
DROP POLICY po_ubah ON po;
CREATE POLICY po_ubah ON po FOR UPDATE TO ktu_app
  USING (po_terlihat(site_tujuan_id, gudang_tujuan_id, dibuat_oleh))
  WITH CHECK (dibuat_oleh <> app_uid() AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['PO'], site_tujuan_id)));

DROP POLICY po_revisi_ubah ON po_revisi;
CREATE POLICY po_revisi_ubah ON po_revisi FOR UPDATE TO ktu_app
  USING (EXISTS (SELECT 1 FROM po WHERE po.id = po_revisi.po_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid() AND app_pembuat_po(po_id) <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['PO'], app_site_dokumen('PO', po_id))));

DROP POLICY retur_ubah ON retur;
CREATE POLICY retur_ubah ON retur FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = retur.po_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['RETUR'], app_site_dokumen('RETUR', id))));

DROP POLICY faktur_ubah ON faktur;
CREATE POLICY faktur_ubah ON faktur FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM po WHERE po.id = faktur.po_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['FAKTUR'], app_site_dokumen('FAKTUR', id))));

DROP POLICY nota_ubah ON nota;
CREATE POLICY nota_ubah ON nota FOR UPDATE TO ktu_app
  USING (dibuat_oleh = app_uid() OR EXISTS (SELECT 1 FROM faktur f WHERE f.id = nota.faktur_id))
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['NOTA'], app_site_dokumen('NOTA', id))));

DROP POLICY koreksi_ritase_putus ON koreksi_ritase;
CREATE POLICY koreksi_ritase_putus ON koreksi_ritase FOR UPDATE TO ktu_app
  USING (dibuat_oleh <> app_uid())
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['KOREKSI_RITASE'], site_id)));

DROP POLICY penutupan_periode_putus ON penutupan_periode;
CREATE POLICY penutupan_periode_putus ON penutupan_periode FOR UPDATE TO ktu_app
  USING (dibuat_oleh <> app_uid())
  WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid()
              AND (app_peran() = 'ADMIN' OR app_tugas(ARRAY['TUTUP_PERIODE'], NULL)));
