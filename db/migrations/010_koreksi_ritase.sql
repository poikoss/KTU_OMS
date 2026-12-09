-- Koreksi ritase lewat pengajuan + persetujuan orang lain (maker-checker). Catatan ritase asli TIDAK
-- pernah diubah (trigger ritase_tetap, migration 009):
--   BATAL : ritase asli dinyatakan tidak berlaku setelah disetujui.
--   UBAH  : setelah disetujui, dibuat ritase PENGGANTI (baris baru) yang menunjuk ke aslinya.
-- Ritase "berlaku" = tidak punya koreksi berstatus DISETUJUI. Site tidak bisa dikoreksi.
-- Batas waktu koreksi & kaitannya dengan periode insentif: TERTUNDA (Q-INC).
ALTER TABLE ritase ADD COLUMN menggantikan_id uuid REFERENCES ritase(id);
ALTER TABLE ritase ADD COLUMN koreksi_id uuid;
CREATE UNIQUE INDEX ritase_pengganti_unik ON ritase (menggantikan_id) WHERE menggantikan_id IS NOT NULL;

CREATE TABLE koreksi_ritase (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  ritase_id uuid NOT NULL REFERENCES ritase(id),
  site_id uuid NOT NULL REFERENCES site(id),           -- salinan site ritase asli (untuk cakupan & RLS)
  jenis text NOT NULL CHECK (jenis IN ('BATAL','UBAH')),
  tanggal date, driver_karyawan_id uuid REFERENCES karyawan(id), unit text,
  jumlah_rit int CHECK (jumlah_rit >= 0), jam_kerja numeric(5,2), catatan text,
  alasan text NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text,
  CHECK (jenis = 'BATAL' OR (tanggal IS NOT NULL AND driver_karyawan_id IS NOT NULL AND unit IS NOT NULL AND jumlah_rit IS NOT NULL))
);
ALTER TABLE ritase ADD CONSTRAINT ritase_koreksi_fk FOREIGN KEY (koreksi_id) REFERENCES koreksi_ritase(id);
-- Satu ritase hanya boleh punya satu koreksi yang sedang diajukan atau sudah disetujui.
CREATE UNIQUE INDEX koreksi_ritase_satu ON koreksi_ritase (ritase_id) WHERE status IN ('DIAJUKAN','DISETUJUI');

-- Isi pengajuan terkunci; hanya keputusan yang boleh diisi, sekali, dari DIAJUKAN. Tidak bisa dihapus.
CREATE FUNCTION koreksi_ritase_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Koreksi ritase tidak boleh dihapus' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'DIAJUKAN' OR NEW.status = 'DIAJUKAN'
     OR (to_jsonb(NEW) - ARRAY['status','diputus_oleh','diputus_pada','catatan_putusan'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','diputus_oleh','diputus_pada','catatan_putusan']) THEN
    RAISE EXCEPTION 'Isi koreksi ritase tidak boleh diubah' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER koreksi_ritase_tetap BEFORE UPDATE OR DELETE ON koreksi_ritase FOR EACH ROW EXECUTE FUNCTION koreksi_ritase_tetap();

GRANT SELECT, INSERT, UPDATE ON koreksi_ritase TO ktu_app;
ALTER TABLE koreksi_ritase ENABLE ROW LEVEL SECURITY;
CREATE POLICY koreksi_ritase_baca ON koreksi_ritase FOR SELECT TO ktu_app
  USING (app_peran() IN ('ADMIN','MANAJEMEN') OR (app_izin('insentif.lihat') AND app_site_ok(site_id)));
CREATE POLICY koreksi_ritase_tambah ON koreksi_ritase FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND status = 'DIAJUKAN'
              AND (app_peran() = 'ADMIN' OR (app_izin('ritase.buat') AND app_site_ok(site_id))));
-- Memutus: tidak oleh pembuatnya (lapis kedua; penugasan dicek di layanan).
CREATE POLICY koreksi_ritase_putus ON koreksi_ritase FOR UPDATE TO ktu_app
  USING (dibuat_oleh <> app_uid()) WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid());

-- Ritase pengganti dicatat oleh penyetuju koreksi (mis. Manajemen yang tidak memegang ritase.buat).
DROP POLICY ritase_tambah ON ritase;
CREATE POLICY ritase_tambah ON ritase FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND (
    (koreksi_id IS NULL AND menggantikan_id IS NULL AND (app_peran() = 'ADMIN' OR (app_izin('ritase.buat') AND app_site_ok(site_id))))
    OR (koreksi_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM koreksi_ritase kr WHERE kr.id = koreksi_id AND kr.jenis = 'UBAH' AND kr.status = 'DISETUJUI'
        AND kr.diputus_oleh = app_uid() AND kr.ritase_id = menggantikan_id AND kr.site_id = ritase.site_id))));
