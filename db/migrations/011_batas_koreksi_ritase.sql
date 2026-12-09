-- Batas waktu pengajuan koreksi ritase (TERTUNDA keputusan KTU, Q-INC).
-- Nilai awal "TANPA_BATAS" = perilaku yang sudah berjalan (belum ada batas), berstatus SEMENTARA.
-- Admin mengisi jumlah hari lewat halaman Pengaturan setelah KTU memutuskan, wajib dengan dasar keputusan.
INSERT INTO pengaturan (kunci, nilai, status, rujukan, keterangan)
VALUES ('batas_koreksi_ritase', '{"mode":"TANPA_BATAS"}', 'SEMENTARA', 'Q-INC',
        'Berapa hari sejak tanggal ritase pengajuan koreksi masih diterima. Belum ditetapkan KTU: tanpa batas.')
ON CONFLICT (kunci) DO NOTHING;
