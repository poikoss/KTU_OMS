# Uji browser & pemeriksaan database (pengembangan lokal)

Skrip Playwright dan pemeriksaan data yang dipakai pada regresi penuh. Bukan bagian dari `npm test`.

Syarat: `npm run db` dan `npm run dev` berjalan; jalankan dari akar proyek, karena skrip membaca `.env.local` lewat `tests/e2e/bantu.ts`.
Skrip memakai **database development (`ktu_oms`) dan data sintetis saja**.

```sh
NODE_PATH=node_modules npx tsx tests/browser/<skrip>.ts
```

| Skrip | Isi | Mengubah data? |
|---|---|---|
| `regresi-ui.ts` | 7 akun demo × 35 rute × desktop & HP; `PERAN=a,b` untuk sebagian | Hanya sesi & audit masuk |
| `konsistensi.ts` | 17 pemeriksaan konsistensi data (`DBN=` untuk database lain) | Tidak |
| `po-rls-ui.ts` | Tampilan PO per peran (`PO_ID=` wajib) | Tidak |
| `rls-detail-ui.ts` | Detail dokumen per peran | Tidak |
| `putus-po-ui.ts` | Persetujuan PO oleh penyetuju (`PO_ID=` PO berstatus DIAJUKAN) | Ya: PO menjadi TERBIT |
| `akun-rls-ui.ts` | Buat akun, salah password, ganti password, keluar, MFA Manajemen | Ya: akun uji `uji.rlsui*`/`uji.rlsmgr*` baru setiap kali |
| `koreksi-ritase-ui.ts`, `koreksi-ritase-mgr.ts`, `periode-ui.ts`, `batas-ui.ts`, `insentif-ui.ts` | Alur insentif driver | Ya: data `UJI-*` sintetis |
| `kirim-ganda-ui.ts`, `reset-ui.ts`, `impor-reset-ui.ts` | Klik ganda, reset formulir | Ya: data `UJI-*` sintetis |
| `bersih-ui.ts`, `cek-kunci-ui.ts` | Pembersihan `kunci_aksi` (`bersih-ui` keluar kode 2 = TIDAK DIUJI bila pembersihan sudah jalan < 1 jam) | Ya: satu `kunci_aksi` kedaluwarsa |
| `id-salah-ui.ts` | Semua rute detail menjawab 404 (bukan 500) untuk ID tidak sah/tidak ada | Tidak |
| `tautan-ui.ts` | 7 peran: semua tautan internal yang terlihat (2 tingkat) tidak 404/500 | Tidak (hanya GET) |
| `buat-po-ui.ts` | Menyiapkan PO sintetis DIAJUKAN (Purchasing) lalu mencetak `PO_ID` untuk `putus-po-ui` | Ya: satu PO contoh |
| `jaga-ui.ts` | Peringatan perubahan belum disimpan muncul hanya bila isian diubah (3 formulir, dengan kontrol) | Tidak |
| `persetujuan-ui.ts` | Saringan jenis (`?status=`) | `probe-http.ts` | pencarian antrean Persetujuan, dengan kasus cocok/tidak cocok (keluar 2 = TIDAK DIUJI bila antrean kosong) | Tidak |
| `gerbang-ui.ts` | Gerbang staging: penolakan tanpa/salah kredensial, bypass prefetch/RSC, login+MFA di belakang gerbang (butuh `KTU_UJI_ENV_FILE`, `KTU_UJI_URL`) | Tidak |
| `prefetch-api-ui.ts` | Tidak ada prefetch router ke `/api` (build produksi; di dev TIDAK DIUJI) | Tidak |
| `beranda-ui.ts` | Beranda per peran: kartu sesuai izin; Rit bulan ini (Beranda) = Total rit (Insentif); tanpa rupiah; label aktivitas | Tidak |
| `laporan-dasbor-ui.ts` | Dashboard Laporan: 7 bagian, grafik + tabel data, tooltip, saringan site mengubah angka & atur ulang, rentang cepat, tanggal tidak sah, empty state, tidak ada grafik di 18 rute lain, tablet 820px tanpa gulir horizontal, Manajemen melihat nilai, HR/Gudang ditolak; `KTU_UJI_LAYAR=<folder>` untuk tangkapan layar | Tidak |
| `probe-http.ts` | Header keamanan (server dev) | Tidak |
| `probe-prod.ts`, `probe-csrf.ts` | Header & CSRF pada build produksi lokal (`BASE=`, bawaan port 3100) | Tidak (CSRF harus ditolak) |

Skrip yang menambah data tidak menghapusnya. Itu disengaja: data uji tetap ada sebagai jejak (lihat `docs/STATUS_IMPLEMENTASI.md` §6).
