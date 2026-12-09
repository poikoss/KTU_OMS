-- Penutupan periode insentif (maker-checker) dan kaitannya dengan ritase/koreksi ritase.
-- Kebijakan kaitan TERTUNDA keputusan KTU (Q-INC): pengaturan "koreksi_ritase_periode" bernilai awal
-- TIDAK_DIKAITKAN (perilaku sebelumnya). Bila Admin mengubahnya ke KUNCI berdasarkan keputusan KTU,
-- ritase bertanggal di dalam periode yang sudah DITUTUP tidak bisa dicatat, dikoreksi, atau menjadi
-- tanggal tujuan perubahan. Nilai yang tidak dikenali diperlakukan sebagai KUNCI (gagal tertutup).

-- 1) Periode: status DITUTUP, tidak tumpang tindih, tidak bisa dibuka lagi.
ALTER TABLE insentif_periode DROP CONSTRAINT insentif_periode_status_check;
ALTER TABLE insentif_periode ADD CONSTRAINT insentif_periode_status_check CHECK (status IN ('PERSIAPAN','DITUTUP'));
ALTER TABLE insentif_periode ADD COLUMN ditutup_oleh uuid REFERENCES pengguna(id);
ALTER TABLE insentif_periode ADD COLUMN ditutup_pada timestamptz;
ALTER TABLE insentif_periode ADD COLUMN penutupan_id uuid;
ALTER TABLE insentif_periode ADD CONSTRAINT insentif_periode_tidak_tumpang
  EXCLUDE USING gist (daterange(mulai, selesai, '[]') WITH &&);

-- 2) Pengajuan penutupan: diajukan satu orang, diputus orang lain.
CREATE TABLE penutupan_periode (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor text NOT NULL UNIQUE,
  periode_id uuid NOT NULL REFERENCES insentif_periode(id),
  alasan text NOT NULL,
  status text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN','DISETUJUI','DITOLAK')),
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh uuid REFERENCES pengguna(id),
  diputus_pada timestamptz,
  catatan_putusan text
);
ALTER TABLE insentif_periode ADD CONSTRAINT insentif_periode_penutupan_fk FOREIGN KEY (penutupan_id) REFERENCES penutupan_periode(id);
CREATE UNIQUE INDEX penutupan_periode_satu ON penutupan_periode (periode_id) WHERE status IN ('DIAJUKAN','DISETUJUI');

CREATE FUNCTION penutupan_periode_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Pengajuan penutupan periode tidak boleh dihapus' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'DIAJUKAN' OR NEW.status = 'DIAJUKAN'
     OR (to_jsonb(NEW) - ARRAY['status','diputus_oleh','diputus_pada','catatan_putusan'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','diputus_oleh','diputus_pada','catatan_putusan']) THEN
    RAISE EXCEPTION 'Isi pengajuan penutupan periode tidak boleh diubah' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER penutupan_periode_tetap BEFORE UPDATE OR DELETE ON penutupan_periode FOR EACH ROW EXECUTE FUNCTION penutupan_periode_tetap();

GRANT SELECT, INSERT, UPDATE ON penutupan_periode TO ktu_app;
ALTER TABLE penutupan_periode ENABLE ROW LEVEL SECURITY;
CREATE POLICY penutupan_periode_baca ON penutupan_periode FOR SELECT TO ktu_app
  USING (app_peran() IN ('ADMIN','MANAJEMEN') OR app_izin('insentif.lihat'));
CREATE POLICY penutupan_periode_tambah ON penutupan_periode FOR INSERT TO ktu_app
  WITH CHECK (dibuat_oleh = app_uid() AND status = 'DIAJUKAN' AND (app_peran() = 'ADMIN' OR app_izin('konfigurasi.kelola')));
CREATE POLICY penutupan_periode_putus ON penutupan_periode FOR UPDATE TO ktu_app
  USING (dibuat_oleh <> app_uid()) WITH CHECK (diputus_oleh = app_uid() AND dibuat_oleh <> app_uid());

-- 3) Jumlah koreksi ritase yang masih menunggu dan menyentuh periode (tanggal asli ATAU tanggal tujuan),
--    dihitung lintas site: penyetuju penutupan belum tentu bisa melihat semua site.
CREATE FUNCTION koreksi_menunggu_periode(p_periode uuid) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM koreksi_ritase x JOIN ritase r ON r.id = x.ritase_id JOIN insentif_periode p ON p.id = p_periode
  WHERE x.status = 'DIAJUKAN' AND (r.tanggal BETWEEN p.mulai AND p.selesai OR x.tanggal BETWEEN p.mulai AND p.selesai)
$$;
REVOKE ALL ON FUNCTION koreksi_menunggu_periode(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION koreksi_menunggu_periode(uuid) TO ktu_app;

-- 4) Menutup = satu-satunya perubahan yang boleh pada periode: PERSIAPAN → DITUTUP oleh penyetuju
--    pengajuan yang disetujui, tanpa koreksi ritase yang masih menunggu. Kolom lain tetap.
GRANT UPDATE (status, ditutup_oleh, ditutup_pada, penutupan_id) ON insentif_periode TO ktu_app;
CREATE FUNCTION insentif_periode_tutup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'PERSIAPAN' OR NEW.status <> 'DITUTUP'
     OR (to_jsonb(NEW) - ARRAY['status','ditutup_oleh','ditutup_pada','penutupan_id'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','ditutup_oleh','ditutup_pada','penutupan_id']) THEN
    RAISE EXCEPTION 'Periode insentif hanya bisa ditutup, dan yang sudah ditutup tidak bisa dibuka lagi' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.ditutup_oleh IS DISTINCT FROM app_uid() OR NOT EXISTS (
       SELECT 1 FROM penutupan_periode t WHERE t.id = NEW.penutupan_id AND t.periode_id = NEW.id
         AND t.status = 'DISETUJUI' AND t.diputus_oleh = NEW.ditutup_oleh) THEN
    RAISE EXCEPTION 'Periode hanya ditutup lewat pengajuan penutupan yang disetujui' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF koreksi_menunggu_periode(NEW.id) > 0 THEN
    RAISE EXCEPTION 'Masih ada koreksi ritase yang menunggu keputusan pada periode ini' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER insentif_periode_tutup BEFORE UPDATE ON insentif_periode FOR EACH ROW EXECUTE FUNCTION insentif_periode_tutup();

-- 5) Pengaturan kaitan (TERTUNDA) dan penguncian lapis kedua.
INSERT INTO pengaturan (kunci, nilai, status, rujukan, keterangan)
VALUES ('koreksi_ritase_periode', '{"mode":"TIDAK_DIKAITKAN"}', 'SEMENTARA', 'Q-INC',
        'Apakah ritase di periode insentif yang sudah ditutup terkunci dari pencatatan dan koreksi. Belum ditetapkan KTU: tidak dikaitkan.')
ON CONFLICT (kunci) DO NOTHING;

-- Kode periode tertutup yang memuat tanggal itu bila penguncian aktif (nilai tak dikenali = aktif); NULL bila tidak terkunci.
CREATE FUNCTION periode_terkunci(p_tanggal date) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.kode FROM insentif_periode p
  WHERE p.status = 'DITUTUP' AND p_tanggal BETWEEN p.mulai AND p.selesai
    AND coalesce((SELECT nilai->>'mode' FROM pengaturan WHERE kunci = 'koreksi_ritase_periode'), '?') <> 'TIDAK_DIKAITKAN'
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION periode_terkunci(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION periode_terkunci(date) TO ktu_app;

CREATE FUNCTION ritase_periode_kunci() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE kode text;
BEGIN
  IF TG_TABLE_NAME = 'ritase' THEN
    kode := periode_terkunci(NEW.tanggal);
  ELSIF TG_OP = 'INSERT' OR NEW.status = 'DISETUJUI' THEN    -- koreksi: pengajuan & persetujuan; penolakan selalu boleh
    kode := coalesce(periode_terkunci((SELECT tanggal FROM ritase WHERE id = NEW.ritase_id)),
                     CASE WHEN NEW.tanggal IS NOT NULL THEN periode_terkunci(NEW.tanggal) END);
  END IF;
  IF kode IS NOT NULL THEN
    RAISE EXCEPTION 'Periode insentif % sudah ditutup; ritase di dalamnya terkunci', kode USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ritase_periode_kunci BEFORE INSERT ON ritase FOR EACH ROW EXECUTE FUNCTION ritase_periode_kunci();
CREATE TRIGGER koreksi_ritase_periode_kunci BEFORE INSERT OR UPDATE ON koreksi_ritase FOR EACH ROW EXECUTE FUNCTION ritase_periode_kunci();
