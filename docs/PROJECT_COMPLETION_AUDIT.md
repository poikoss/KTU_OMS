# Audit Penyelesaian Proyek KTU-OMS

Tanggal: 9 Desember 2026. Lingkungan yang diaudit: **development lokal saja** (PostgreSQL lokal `ktu_oms`, database uji `ktu_oms_test`, data sintetis).
Dokumen ini tidak memuat data perusahaan. Angka di sini adalah penilaian berbobot berbasis bukti, **bukan** pernyataan bahwa sistem aman sepenuhnya atau siap dipakai.
Rincian teknis dan hasil uji lengkap: `docs/STATUS_IMPLEMENTASI.md`.

---

## 1. Ringkasan

| Ukuran | Nilai | Arti singkat |
|---|---|---|
| Penyelesaian pengembangan | **≈ 77%** | Modul inti operasional berfungsi dan teruji sampai database; perhitungan insentif, timesheet, notifikasi, dan lampiran belum ada |
| Kesiapan UAT | **≈ 54%** | Siap untuk **UAT terbatas yang dipandu** di lingkungan lokal dengan data sintetis; belum siap untuk UAT formal oleh pengguna KTU |
| Kesiapan produksi | **≈ 36%** | Belum siap: infrastruktur nyata (persiapan staging sudah tervalidasi lokal), backup/pemulihan, pemantauan, keputusan KTU, migrasi data asli, UAT, dan uji keamanan independen belum ada |
| Status keamanan database (R1) | **DITUTUP**, dengan pengecualian & sisa risiko terdokumentasi (§2.3) | RLS di semua tabel kecuali `schema_migrasi` |

Pekerjaan keamanan yang lulus **tidak** menaikkan penyelesaian fungsi. Ia hanya menaikkan komponen "kontrol keamanan aplikasi & database" pada kesiapan produksi.

---

## 2. Status keamanan

### 2.1 R1 (Row Level Security): DITUTUP, dengan syarat

Semua 49 tabel di skema `public` kini memakai RLS, **kecuali** `schema_migrasi` (§2.3). Saat ini ada 107 kebijakan (diperiksa langsung di katalog database 9 Des 2026).

| Migrasi | Perbaikan keamanan |
|---|---|
| 014 | RLS tabel pembelian (PR, penawaran, PO & revisi, penerimaan, retur, faktur, nota beserta barisnya), vendor, karyawan; hitungan pemakaian data induk lewat fungsi definer agar tetap global |
| 015 | RLS akun, sesi, percobaan login, peran fungsional, penugasan penyetuju, jejak persetujuan, data induk, periode insentif, versi aturan, baris koreksi stok & surat jalan, penomoran. Hak kolom `password_hash`/`mfa_secret_enc`/`mfa_langkah_terakhir` dicabut dari akun aplikasi (juga untuk Admin). Langkah masuk sebelum identitas lewat fungsi `auth_*` yang sempit. Sesi "lolos MFA" hanya bisa dibuat setelah kode diverifikasi database. Penugasan diri sendiri ditolak database. View `pengguna_nama` tanpa kolom rahasia/peran |
| 016 | Kebijakan lama stok, koreksi stok, penerimaan, surat jalan yang hanya memeriksa lokasi kini memeriksa izin + lokasi pada penugasan yang sama; mutasi stok dibatasi per sumber & arah. Semua fungsi SECURITY DEFINER tanpa hak PUBLIC dan `search_path = public, pg_temp` |
| 017 | Izin tidak bisa "dipinjam" antar site; maker-checker ditegakkan database untuk PR, PO & revisi, retur, faktur, nota, koreksi ritase, penutupan periode (pemutus = pengguna saat ini, bukan pembuat, ditugaskan untuk site dokumen); UPDATE dibatasi ke kolom keputusan |

### 2.2 Bukti uji (dijalankan di sesi 9 Des 2026)

| Pemeriksaan | Hasil | Catatan verifikasi |
|---|---|---|
| Uji otomatis `npx vitest run` | **214/214 lulus**, 17 berkas | Dijalankan ulang saat audit ini ditulis |
| Uji RLS lewat SQL langsung | 22 uji di `tests/integrasi/rls-r1.test.ts` + 8 di `regresi-penuh.test.ts` | Bagian dari 214. Per peran, tanpa identitas, dan percobaan menaikkan hak |
| TypeScript `npx tsc --noEmit` | Bersih | Dijalankan ulang saat audit |
| ESLint `npx eslint .` | Bersih | Dijalankan ulang saat audit |
| Build produksi `npx next build` | Berhasil, 47 halaman | Setelah migrasi 017; tidak ada perubahan kode sesudahnya |
| Regresi browser | 7 peran × 35 rute × desktop & HP: **0 temuan** | Setelah migrasi 017 |
| Persetujuan PO lewat browser di bawah maker-checker database | 5/5 lulus | Pembuat tidak mendapat tombol setujui; Manajemen yang ditugaskan menyetujui di HP → PO Terbit; jejak persetujuan atas nama penyetuju; Gudang melihat PO terbit |
| Alur akun lewat browser | 15/15 lulus | Buat akun, salah password, ganti password wajib, keluar + cookie lama mati, aktivasi MFA Manajemen |
| Skrip alur lain | koreksi ritase, periode, kirim ganda, reset formulir, insentif, batas koreksi: semua lulus | |
| Build produksi lokal (sementara, port 3100, sudah dihentikan) | CSP tanpa `unsafe-eval`, HSTS, cookie `Secure`; server action dari Origin asing ditolak | |
| Konsistensi data development | 17 pemeriksaan, 0 temuan | Satu pemeriksaan dulu gagal dijalankan karena salah kolom di skrip; diperbaiki dan kini berjalan |
| `npm audit` | 0 kerentanan | Dari regresi penuh 9 Des; **tidak** dijalankan ulang untuk audit ini |

### 2.3 Sisa risiko keamanan (sistem TIDAK aman sepenuhnya)

1. **RLS melindungi dari bug aplikasi, bukan dari kredensial database yang dicuri.**
   - Identitas pengguna (`app.user_id`) dipasang oleh aplikasi setelah sesi diverifikasi.
   - RLS menahan kesalahan di lapis aplikasi: izin terlewat, kueri salah, atau pengguna yang mencoba melewati layar.
   - Siapa pun yang memegang kredensial `ktu_app` bisa memasang identitas siapa saja, termasuk Admin, sehingga RLS tidak menghalanginya.
   - Perlindungan terhadap kredensial curian ada di luar RLS: rahasia tersimpan aman dan dirotasi, database di jaringan privat tanpa akses publik, koneksi terenkripsi, pemantauan kueri tak wajar, dan prinsip hak minimum. **Belum satu pun ada**, karena infrastruktur belum dibangun.
2. **Hash password dapat diambil lewat fungsi autentikasi yang sempit (R3, sebagian).**
   - Verifikasi argon2 berjalan di Node, sehingga `auth_kredensial(login_id)` tetap mengembalikan hash untuk **satu ID login persis** (tanpa pola, tanpa daftar, tanpa secret MFA).
   - Pemegang kredensial `ktu_app` yang mengetahui sebuah ID login bisa mengambil hash-nya dan mencoba menebak password secara offline.
   - Argon2id (parameter OWASP) memperlambat penebakan tetapi tidak meniadakannya.
   - Opsi penutupan: peran database khusus proses masuk, verifikasi di dalam database, atau layanan autentikasi terpisah.
3. **Pengecualian RLS: `schema_migrasi`.**
   - Hanya dipakai pemilik skema saat migrasi.
   - Akun aplikasi `ktu_app` tidak punya hak SELECT/INSERT/UPDATE/DELETE atas tabel ini (diuji).
   - Risiko bagi akun aplikasi: tidak ada. Pemilik skema tetap berhak penuh, sehingga kredensial pemilik harus dijaga lebih ketat daripada `ktu_app` dan tidak dipakai aplikasi.
4. **Audit (R2).**
   - Jejak audit tidak bisa diubah atau dihapus oleh aplikasi dan tidak bisa ditulis atas nama orang lain.
   - Belum ada rantai hash dan peran penulis/pembaca audit terpisah, sehingga manipulasi oleh pemilik database tidak terdeteksi.
5. **Data yang sengaja terbuka bagi semua pengguna yang sudah masuk.**
   - Nama dan login semua pengguna (`pengguna_nama`).
   - Data induk L1/L2.
   - Ledger stok bagi pemegang `master.lihat` dalam cakupannya (perilaku lama, dipertahankan).
6. **Akun `ktu_app` tidak punya hak `TEMP`/`CREATE` di development.** Hal ini wajib diperiksa ulang di staging/produksi.
7. **Belum ada uji keamanan independen** (uji penetrasi) dan belum ada uji di lingkungan setara produksi.
8. **Riwayat versi hanya lokal.** Repo git lokal dengan commit pertama `ddc22e4` (9 Des); belum ada salinan repo di luar mesin ini (remote privat butuh izin terpisah).
   - Tidak ada riwayat perubahan, tinjauan, atau titik kembali.
   - Commit membutuhkan izin terpisah dari pemilik proyek.

---

## 3. Metrik penyelesaian

### 3.1 Cara menilai

- **100%** = berfungsi dan teruji sampai database (uji otomatis dan/atau browser), tanpa celah yang diketahui selain nilai yang menunggu keputusan KTU tetapi sudah bisa diatur lewat Pengaturan/penugasan.
- **Nilai parsial** = proporsi bagian yang ada dibanding yang diminta spesifikasi. Bagian yang hilang disebut di kolom catatan.
- **0%** = belum dibuat.
- Bobot mencerminkan peran modul dalam operasi harian KTU menurut PROJECT_SPEC (stok, pembelian, distribusi, insentif driver sebagai inti).
- Bobot adalah **penilaian tim pengembang** dan perlu dikonfirmasi KTU.
- Angka dibulatkan; selisih beberapa poin tidak bermakna.

### 3.2 Penyelesaian pengembangan: ≈ 78%

| Modul | Bobot | Skor | Kontribusi | Bukti / yang kurang |
|---|---|---|---|---|
| Masuk, MFA, sesi, akun & akses | 8 | 100 | 8,0 | `auth.test.ts`, `rls-r1.test.ts`, `akun-rls-ui.ts` |
| Data induk | 7 | 100 | 7,0 | `data-induk.test.ts` |
| Stok (masuk, keluar, koreksi, pembalikan, riwayat) | 12 | 95 | 11,4 | Label status stok menunggu Q-INV-4 |
| Distribusi (surat jalan) | 8 | 80 | 6,4 | Belum: lampiran; langkah "Diperiksa/Diketahui" (Q-DIST-1/2) |
| Pembelian (PR → nota) | 15 | 95 | 14,3 | Lengkap; beberapa aturan menunggu Q-PO-1/3 |
| Persetujuan (antrean, maker-checker) | 5 | 100 | 5,0 | `putus-po-ui.ts`, uji I |
| Karyawan (termasuk data pribadi L4) | 6 | 90 | 5,4 | Aturan Q-EMP-1/3 menunggu |
| Insentif driver | 12 | 45 | 5,4 | Ritase, koreksi, batas, periode, penutupan ada; **perhitungan nilai insentif belum dibangun/aktif** (`PERHITUNGAN_AKTIF=false`) sampai Q-INC |
| Timesheet | 5 | 0 | 0 | Belum dibuat |
| Laporan & ekspor | 6 | 85 | 5,1 | Ada dan teruji; perlu penyempurnaan dari masukan UAT |
| Impor Excel/CSV | 5 | 85 | 4,3 | Teruji dengan data sintetis; pemetaan workbook KTU asli belum diuji |
| Beranda/dasbor | 4 | 95 | 3,8 | KPI per peran, antrean kerja, Arahan Manajemen, tren, ringkasan per bidang; diuji 7 peran × desktop/HP (9 Des). Sisa: indikator stok menipis menunggu Q-INV-4 |
| Jejak audit | 2 | 80 | 1,6 | Belum rantai hash (R2) |
| Notifikasi | 3 | 0 | 0 | Belum dibuat |
| Lampiran dokumen pendukung | 2 | 0 | 0 | Belum dibuat |
| **Jumlah** | **100** | | **≈ 78** | |

Penyelesaian pengembangan belum termasuk pekerjaan yang mungkin muncul dari keputusan KTU yang masih menunggu (R4). Sebagian keputusan bisa mengubah alur, sehingga angka ini bisa **turun** setelah keputusan diterima.

### 3.3 Kesiapan UAT: ≈ 54%

| Kriteria | Bobot | Skor | Kontribusi | Keadaan |
|---|---|---|---|---|
| Alur inti berfungsi & teruji | 30 | 90 | 27,0 | Semua alur inti kecuali perhitungan insentif |
| Kontrol keamanan untuk lingkungan uji | 15 | 90 | 13,5 | R1 ditutup; MFA; CSRF; audit |
| Keputusan KTU yang dibutuhkan skenario UAT (penyetuju resmi, peran final Q-ROLE-1/2, alur SJ Q-DIST-1/2) | 15 | 30 | 4,5 | Sebagian besar masih menunggu; penugasan demo hanya contoh |
| Lingkungan UAT terpisah yang bisa diakses penguji KTU | 15 | 0 | 0 | Hanya lokal di mesin pengembang |
| Rencana & skenario UAT, panduan pengguna | 10 | 0 | 0 | TESTING_PLAN dan panduan belum diotorisasi/dibuat |
| Data uji yang mewakili operasi (sintetis) | 10 | 60 | 6,0 | Ada data demo & uji; belum disusun per skenario UAT |
| Akun penguji per peran | 5 | 50 | 2,5 | Akun `*.demo` per peran ada; belum akun penguji bernama |
| **Jumlah** | **100** | | **≈ 54** | |

### 3.4 Kesiapan produksi: ≈ 36%

| Kriteria | Bobot | Skor | Kontribusi | Keadaan |
|---|---|---|---|---|
| Kelengkapan fungsi (dari §3.2) | 20 | 78 | 15,6 | |
| Keputusan bisnis KTU diselesaikan (R4, R5) | 15 | 20 | 3,0 | Sebagian kecil; Q-INC belum |
| Kontrol keamanan aplikasi & database | 15 | 82 | 12,3 | R1 ditutup; migrasi 018 (tanpa akses PUBLIC/anon); R2 terbuka; R3 sebagian |
| Uji keamanan independen (penetrasi) | 5 | 0 | 0 | Belum |
| Infrastruktur: hosting & database privat, HTTPS, manajemen rahasia, staging | 15 | 20 | 3,0 | Persiapan Vercel+Supabase selesai & tervalidasi di simulasi lokal PG 17; **belum ada infrastruktur nyata** |
| Backup terenkripsi & uji pemulihan | 10 | 0 | 0 | Belum ada |
| Pemantauan, peringatan, prosedur insiden | 5 | 0 | 0 | Belum ada |
| Migrasi data KTU asli & rekonsiliasi | 10 | 20 | 2,0 | Alat impor ada dan teruji sintetis; data asli belum diimpor (belum diotorisasi) |
| UAT selesai, persetujuan KTU, pelatihan | 5 | 0 | 0 | Belum |
| **Jumlah** | **100** | | **≈ 36** | |

---

## 4. Peta jalan pekerjaan tersisa

Tanda: **[UAT]** = wajib sebelum UAT formal oleh pengguna KTU; **[PROD]** = wajib sebelum produksi; **[UAT+PROD]** = keduanya.

### P0 — Penghalang kritis

| # | Pekerjaan | Untuk | Bergantung pada |
|---|---|---|---|
| P0-1 | Kode ke sistem kendali versi (repositori privat, tanpa rahasia/data perusahaan). **Selesai 9 Des: commit pertama `ddc22e4`, tanpa remote** | UAT+PROD | Izin pemilik proyek (identitas & commit pertama) |
| P0-2 | Keputusan KTU: penyetuju resmi per jenis dokumen & site, peran fungsional final (Q-ROLE-1/2) | UAT+PROD | KTU |
| P0-3 | Lingkungan staging/UAT terpisah dan privat, HTTPS, manajemen rahasia; terapkan migrasi 001–017; periksa ulang hak `ktu_app` (tanpa TEMP/CREATE) dan uji SQL per peran di sana | UAT+PROD | Persetujuan infrastruktur |
| P0-4 | Rencana & skenario UAT, panduan singkat per peran, akun penguji bernama | UAT | Otorisasi dokumen TESTING_PLAN |
| P0-5 | Backup terenkripsi terjadwal + uji pemulihan terdokumentasi | PROD | P0-3 |
| P0-6 | Pemantauan & peringatan (ketersediaan, galat, kueri tak wajar, percobaan masuk), prosedur insiden | PROD | P0-3 |
| P0-7 | Validasi Q-INC (tarif, rumus, identitas driver, batas koreksi, kunci periode); perhitungan insentif tetap nonaktif sampai itu | PROD (bila insentif termasuk cakupan peluncuran) | KTU |
| P0-8 | Migrasi data KTU asli: pemetaan workbook, impor ke staging, karantina, rekonsiliasi saldo awal (opening stock kosong ≠ nol) | PROD | Otorisasi KTU |
| P0-9 | Penyiapan Admin awal lewat proses satu kali yang aman; tanpa akun demo di produksi | PROD | P0-3 |
| P0-10 | UAT oleh pengguna KTU dan persetujuan tertulis; uji keamanan independen di staging | PROD | P0-3, P0-4 |

### P1 — Prioritas tinggi

| # | Pekerjaan | Untuk |
|---|---|---|
| P1-1 | Keputusan KTU lain yang mengubah perilaku: Q-INV-3/4, Q-PO-1/3/5, Q-DIST-1/2/3, Q-EMP-1/3, Q-SEC-3; konfirmasi aturan R5 | UAT (sebagian) + PROD |
| P1-2 | Perhitungan insentif driver (setelah P0-7) dan laporannya | PROD |
| P1-3 | Timesheet | PROD (bila termasuk cakupan peluncuran) |
| P1-4 | Notifikasi (ajuan menunggu, keputusan, kiriman tiba) | PROD; diinginkan saat UAT |
| P1-5 | Lampiran dokumen pendukung (surat jalan, PO, faktur) dengan penyimpanan privat & pemindaian | PROD |
| P1-6 | Langkah "Diperiksa/Diketahui" surat jalan (setelah Q-DIST-1/2) | PROD |
| P1-7 | R2: fungsi pencatat audit, peran audit terpisah, rantai hash | PROD |
| P1-8 | Pelatihan pengguna & materi operasional | PROD |

### P2 — Prioritas menengah

| # | Pekerjaan | Untuk |
|---|---|---|
| P2-1 | Penyempurnaan dasbor dan UI/UX dari masukan UAT (dengan tetap mempertahankan desain Noisecore yang disetujui) | PROD |
| P2-2 | R3: tutup sisa pengambilan hash (peran database khusus masuk / layanan autentikasi) | PROD (disarankan) |
| P2-3 | Uji beban & kinerja dengan volume data setara KTU | PROD |
| P2-4 | Regresi browser otomatis pada build produksi di staging (CI); skrip browser dipindah ke repositori tanpa kredensial | PROD |
| P2-5 | Dokumen teknis: DATABASE_SCHEMA, ERD, SECURITY_POLICY, BACKUP_AND_RECOVERY, DATA_IMPORT_GUIDE, DEPLOYMENT_GUIDE | PROD |
| P2-6 | Rotasi kredensial & prosedur penggantian kunci enkripsi MFA | PROD |

### P3 — Pengembangan lanjutan (belum diminta; hanya kandidat)

- Integrasi dengan sistem akuntansi/penggajian KTU, bila KTU memintanya.
- Analitik lanjutan dan laporan tambahan.
- Mode kerja terbatas saat sinyal lemah di site.
- Ekspor/arsip jangka panjang dan kebijakan retensi data.

---

## 5. Jawaban langsung

- **Siap untuk UAT terbatas?**
  - **Ya, bersyarat**, untuk sesi UAT terbatas yang **dipandu** pengembang di lingkungan lokal, memakai data sintetis dan akun demo, mencakup stok, pembelian, distribusi, persetujuan, akun, data induk, laporan, dan pencatatan ritase.
  - **Belum** untuk UAT formal oleh pengguna KTU: butuh P0-1 sampai P0-4.
  - Perhitungan insentif tidak bisa di-UAT sampai Q-INC divalidasi.
- **Siap untuk produksi?**
  - **Tidak.**
  - Infrastruktur, backup & pemulihan, pemantauan, migrasi data asli, keputusan KTU, UAT, dan uji keamanan independen belum ada (P0-3 sampai P0-10).

## Pembaruan 9 Des 2026 — putaran UI & daftar (commit 2b6f189 … a62477a)

- Sidebar desktop: penuh ↔ rail ikon (cookie `ktu_sidebar`), label tetap terbaca pembaca layar; drawer HP tetap; lencana dev Next dimatikan.
- Beranda: kepala ringkas, KPI per peran, antrean kerja + Arahan Manajemen, grafik tren batang (dengan tabel tersembunyi untuk pembaca layar), kartu ringkasan per bidang, pergerakan stok + aktivitas. Semua angka dari kueri nyata.
- Daftar PR/PO/Surat Jalan/Koreksi: chip status berjumlah + pencarian; Penawaran: pencarian; Akun & Karyawan: bilah angka.
- Paginasi 50 baris (opsional di layanan; pemilih formulir tidak terpengaruh) menggantikan pemotongan diam-diam 200–500 baris.
- B10 (bocor identitas vendor di daftar penawaran) diperbaiki + uji regresi.
- Verifikasi: tsc, ESLint bersih; vitest 18 berkas / 218 uji lulus; `next build` sukses; `regresi-ui` 7 peran × desktop/HP: 0 temuan; konsistensi, rls-detail-ui, probe-http, probe-prod, probe-csrf lulus.
- Belum: `po-rls-ui` tidak dijalankan ulang di putaran ini (butuh `PO_ID`); skrip alur yang mengubah data tidak dijalankan ulang; halaman detail/formulir tidak ditata ulang.

## Pembaruan 9 Des 2026 — persiapan staging Vercel + Supabase

- Kesiapan produksi ≈ 32% → **≈ 36%**: infrastruktur 0 → 20 (persiapan & validasi simulasi, belum ada infrastruktur
  nyata); keamanan 80 → 82 (migrasi 018). Backup & uji pemulihan tetap 0 (TIDAK DIUJI).
- Penyelesaian pengembangan & UAT tidak berubah oleh putaran ini (tidak ada fitur bisnis baru).
- Rincian: `docs/STAGING_VERCEL_SUPABASE.md`, `docs/STATUS_IMPLEMENTASI.md` §8.

