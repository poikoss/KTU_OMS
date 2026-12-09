# Status Implementasi KTU-OMS

Diperbarui: 9 Desember 2026, setelah regresi penuh, penutupan R1 (migrasi 014–017), dan **persiapan staging Vercel + Supabase** (migrasi 018; lihat §8 dan `docs/STAGING_VERCEL_SUPABASE.md`).
Lingkungan: **development lokal saja** (PostgreSQL lokal `ktu_oms`, database uji `ktu_oms_test`, data sintetis).
Dokumen ini tidak memuat data perusahaan. Status di sini **bukan** pernyataan siap produksi.

Persentase penyelesaian, kesiapan UAT/produksi, dan peta jalan P0–P3: `docs/PROJECT_COMPLETION_AUDIT.md`.

Acuan: `~/Documents/KTU/PROJECT_SPEC.md`, `SYSTEM_ARCHITECTURE.md` (Revisi 3), `ROLE_PERMISSION_MATRIX.md`, `BUSINESS_QUESTIONS.md`.

---

## 1. Hasil verifikasi terakhir

| Pemeriksaan | Hasil |
|---|---|
| Unit + integrasi (`npx vitest run`) | **269/269 lulus**, 26 berkas (putaran Dashboard Laporan, 2026-12-10: + `periode-laporan`, `grafik-hanya-laporan`, `integrasi/analitik`). Termasuk `rls-r1.test.ts` dan `regresi-penuh.test.ts` |
| TypeScript (`npx tsc --noEmit`) | Bersih |
| ESLint (`npx eslint .`) | Bersih |
| Build produksi (`npx next build`) | Berhasil, 47 halaman |
| Staging (simulasi Supabase PG 17, build produksi) | `staging:verifikasi` 18 LULUS / 0 GAGAL / 1 TIDAK DIUJI (TLS); gerbang 12/12; maker-checker 8/8; regresi-ui 0 temuan; probe-prod/csrf/http LULUS. Rincian §8 |
| Regresi browser per peran (7 akun demo × 35 rute × desktop & HP), diulang setelah migrasi 017 | 0 temuan: menu = akses server, tanpa galat konsol, tanpa meluber, tanpa id ganda/label yatim |
| Skrip alur browser (koreksi ritase, periode, batas koreksi, reset formulir, kirim ganda, insentif; PO per peran; **akun**: buat akun, salah password, ganti password wajib, keluar + cookie lama mati, aktivasi MFA Manajemen; **persetujuan PO** oleh penyetuju setelah maker-checker database) | Semua lulus (hasil per skrip di §7) |
| Probe HTTP (dev & build produksi lokal) | Tanpa sesi → dialihkan/401; sesi palsu ditolak; API ekspor/impor menolak tanpa izin (403); header keamanan lengkap; produksi: CSP tanpa `unsafe-eval`, HSTS, cookie `Secure`+`HttpOnly`+`SameSite=Lax` |
| CSRF (server action asli dikirim ulang dari Origin asing dengan sesi sah) | Ditolak, data tidak tercipta |
| Audit konsistensi data development (17 pemeriksaan) | 0 temuan. Catatan: pemeriksaan "PO baris: diterima > dipesan" ternyata gagal dijalankan (salah kolom di skrip) pada laporan regresi sebelumnya; sudah diperbaiki dan kini benar-benar berjalan (0) (saldo minus, pembalikan ganda, SJ tanpa mutasi, maker-checker dilanggar, keputusan tanpa jejak, periode tumpang tindih, Admin/Manajemen tanpa MFA, rahasia di audit, dll.) |
| `npm audit` (produksi & dev) | 0 kerentanan |
| Kerahasiaan repositori | `.gitignore` menutup `.env*`, workbook, CSV, dump, backup; tidak ada berkas semacam itu di folder aplikasi selain `.env.local` (diabaikan) |

Cara menjalankan ulang: `npm run db` (terminal lain), lalu `npx vitest run`, `npx tsc --noEmit`, `npx eslint .`, `npx next build`.

---

## 2. Status per modul

PASS = berfungsi dan teruji sampai database. PARTIAL = bagian inti berfungsi, ada bagian yang belum dibuat atau celah yang tercatat. FAIL = tidak berfungsi (tidak ada).

| Modul | Status | Catatan |
|---|---|---|
| Masuk, MFA, sesi, penguncian | **PASS** | MFA wajib Admin & Manajemen; kunci akun & batas per IP; sesi dihapus saat nonaktif/reset; reset password oleh Admin dengan password sementara. Sejak 015: langkah sebelum identitas lewat fungsi `auth_*` sempit; hash/secret tidak terbaca lewat kueri biasa; sesi "lolos MFA" hanya bisa dibuat setelah kode diverifikasi database |
| Akun & Akses, penugasan persetujuan | **PASS** | Tidak bisa memberi diri sendiri kewenangan (kini juga di database); perubahan tercatat; Karyawan tidak bisa mengubah peran/akun sendiri lewat SQL |
| Beranda (dasbor) & Arahan Manajemen | **PASS** | Bagian & angka sesuai izin dan cakupan site. Sejak 2026-12-10 **tanpa grafik**: tren 6 bulan tampil sebagai tabel angka (+ tautan ke Dashboard Laporan); proporsi karyawan per site sebagai jumlah + persen |
| Data Induk (barang, site, gudang, satuan, kategori, vendor) | **PASS** | Tidak bisa dihapus; kode permanen; pengaman nonaktif bila masih dipakai |
| Stok (masuk, keluar, koreksi, pembalikan, riwayat) | **PASS** | Ledger tidak bisa diubah; koreksi lewat maker-checker; konkurensi teruji. Label status stok menunggu Q-INV-4 |
| Distribusi (Surat Jalan) | **PARTIAL** | Buat/kirim/terima/batal berfungsi, rollback & konkurensi teruji. Belum ada: lampiran dokumen pendukung; langkah "Diperiksa/Diketahui" menunggu Q-DIST-1/2 |
| Pembelian (PR, penawaran, PO & revisi, penerimaan, retur, faktur, nota) | **PASS** | Alur lengkap & maker-checker berfungsi; Q-PO-5 kedua mode teruji. RLS lapis kedua di semua tabel pembelian & vendor (migrasi 014), teruji per peran |
| Karyawan | **PASS** | Data pribadi (L4) di tabel terpisah dengan RLS, termasking, membuka nilai asli tercatat. Tabel `karyawan` kini juga ber-RLS (migrasi 014) |
| Persetujuan | **PASS** | Konsisten dengan menu; antrean per penugasan. Sejak 017, untuk semua jenis dokumen database menegakkan: pemutus = pengguna saat ini, bukan pembuat, ditugaskan untuk site dokumen; hanya kolom keputusan yang bisa diubah |
| Insentif Driver | **PARTIAL** | Ritase, koreksi (maker-checker), batas waktu koreksi, periode & penutupan berfungsi. **Perhitungan nilai insentif sengaja nonaktif** (`PERHITUNGAN_AKTIF=false`) sampai Q-INC divalidasi; timesheet terpisah belum ada |
| Laporan & Ekspor | **PASS** | Ekspor butuh izin `ekspor` dan tercatat; harga hanya untuk pemegang izin harga. **Dashboard Laporan** (`/laporan`) = satu-satunya tempat grafik: ringkasan operasional, pengadaan (status, nilai sebelum PPN, median waktu proses), persediaan (per baris pergerakan, per site/gudang, barang paling sering keluar), distribusi, SDM (tenaga kerja; rit tercatat tanpa rupiah), perbandingan periode & bulan ke bulan. Saringan tanggal/site/gudang/kategori/pembanding teruji mengubah angka; pembanding yang sebagian sebelum catatan pertama tidak dihitung perubahannya. **Kehadiran: TIDAK TERSEDIA** (belum ada modul/tabel absensi) — ditampilkan sebagai empty state. Aturan "grafik hanya di /laporan" dijaga `tests/unit/grafik-hanya-laporan.test.ts` & `tests/browser/laporan-dasbor-ui.ts` |
| Impor Excel/CSV | **PASS** | Staging, karantina per baris, konfirmasi Admin, transaksi utuh/rollback, makro & rumus ditolak |
| Jejak Audit | **PARTIAL** | Tidak bisa diubah/dihapus; penyamaran rahasia; sejak migrasi 013 tidak bisa ditulis atas nama orang lain. Belum: rantai hash & peran database audit terpisah (lihat §4 R2) |
| Pengaturan | **PASS** | Perubahan wajib dasar keputusan KTU; nilai pending tetap "Sementara" |
| Notifikasi | **Belum dibuat** | Disebut di PROJECT_SPEC; saat ini hanya "Perlu perhatian" dan antrean di Beranda |

---

## 3. Bug yang ditemukan & diperbaiki pada regresi penuh 9 Des 2026

| # | Bug | Dampak | Perbaikan | Uji regresi |
|---|---|---|---|---|
| B1 | Kebijakan RLS `audit_log_tambah` = `WITH CHECK (true)`: transaksi atas nama pengguna A bisa menulis catatan audit atas nama B | Pemalsuan jejak audit bila lapis aplikasi bocor | Migrasi `013_audit_identitas.sql`: dengan identitas, `pengguna_id` harus sama; tanpa identitas (proses masuk) tetap boleh | `tests/integrasi/regresi-penuh.test.ts` |
| B2 | (Ditemukan saat membuat penutupan periode) pengaju yang memutus pengajuannya sendiri mendapat pesan syarat isi, bukan penolakan akses | Penolakan tidak tercatat sebagai akses ditolak | Cek wewenang lebih dulu di `putusTutupPeriode` & `putusKoreksiRitase` | `tests/integrasi/insentif.test.ts` |
| B3 | (Ditemukan pada uji koreksi ritase) id isian formulir kembar bila dua formulir di satu halaman memakai nama isian sama | Label menunjuk isian yang salah (aksesibilitas) | `useId` di `src/components/form.tsx`; regresi browser kini memeriksa id ganda & label yatim | `regresi-ui.ts` |

| B4 | (Ditemukan saat menutup R1) daftar PO menampilkan & bisa dicari berdasarkan nama vendor bagi pengguna tanpa `harga.lihat` (mis. Logistik Gudang), padahal halaman detail PO menyembunyikannya | Info vendor (L3) bocor ke peran yang tidak berhak | `daftarPO` membuang kolom vendor & pencarian vendor tanpa `harga.lihat`; kolom "Vendor" hanya tampil bagi pemegang `harga.lihat` | `regresi-penuh.test.ts` (B4), `po-rls-ui.ts` |
| B5 | (Ditemukan pada regresi browser) `pilihan()` data induk & `pilihanAudit()` menjalankan beberapa kueri bersamaan di satu koneksi transaksi (`Promise.all`) | Peringatan pg; akan menjadi galat di pg@9 | Kueri dijalankan berurutan | `regresi-ui.ts` (galat konsol) |

| B6 | (R1 tahap 2) Kebijakan `stok_mutasi`, `koreksi_stok`, `penerimaan`, `surat_jalan` (002) hanya memeriksa lokasi, tanpa izin | Pengguna berpenugasan global tanpa izin stok (mis. HR) bisa membaca ledger, menambah mutasi, dan memutus koreksi stok lewat SQL | Migrasi 016: izin + lokasi pada penugasan yang sama; mutasi dibatasi per sumber & arah | `rls-r1.test.ts` (G) |
| B7 | (R1 tahap 2) Izin & lokasi diperiksa terpisah (`app_izin(x) AND app_site_ok(s)`) di `pr`, `po_terlihat`, `ritase`, `koreksi_ritase`, `surat_jalan_baris` | Izin dari penugasan site A bisa "dipinjam" ke site B bila pengguna punya peran lain di B | Migrasi 017: `app_izin_site`/`app_izin_gudang` | `rls-r1.test.ts` (H) |
| B8 | (R1 tahap 2) Maker-checker belum ditegakkan database: kebijakan UPDATE `pr`, `po`, `po_revisi`, `retur`, `faktur`, `nota` (014) hanya visibilitas; `koreksi_ritase`/`penutupan_periode` hanya "bukan pembuat" | Siapa pun yang melihat dokumen bisa mengubah statusnya (dan isinya) lewat SQL | Migrasi 017: pemutus = diri sendiri, bukan pembuat, ditugaskan untuk site dokumen; UPDATE kolom dibatasi ke kolom keputusan | `rls-r1.test.ts` (I), `regresi-penuh.test.ts` |
| B9 | Hash password & secret MFA bisa dibaca kueri biasa oleh akun aplikasi; sesi bisa dibuat untuk akun lain | Bocornya hash/secret bila ada celah SQL di aplikasi; pembajakan sesi | Migrasi 015: hak kolom dicabut, fungsi `auth_*` sempit, kebijakan sesi milik sendiri + syarat MFA | `rls-r1.test.ts` (A), skrip `akun-rls-ui.ts` |
| B10 | Daftar Penawaran Vendor menampilkan nama vendor & nomor dokumen vendor kepada pengguna `po.lihat` tanpa `harga.lihat`; pencarian juga mencocokkan nama vendor | Identitas vendor terlihat oleh yang tidak berwenang (pola sama dengan B4) | `daftarPenawaran`: kolom vendor/nomor vendor dibuang dan pencarian hanya nomor bagi yang tanpa `harga.lihat`; kolom Vendor disembunyikan di halaman | `regresi-penuh.test.ts` (B10) |

Uji baru tanpa bug: Q-PO-5 mode "Ya" (hanya di database uji): penerimaan menambah stok, retur disetujui mengurangi stok, retur yang membuat saldo minus ditolak utuh (status & jejak tidak berubah).

Riwayat perbaikan sebelumnya (8–9 Des): kunci advisory pada pembalikan & retur bersamaan, proteksi klik ganda (`kunci_aksi`) + pembersihan berkala, reset formulir React 19, konsistensi halaman Persetujuan.

---

## 4. Risiko tersisa

| # | Risiko | Tingkat | Rencana |
|---|---|---|---|
| R1 | **CLOSED / DITUTUP (9 Des), dengan pengecualian `schema_migrasi` dan sisa risiko di §4.1.** Semua tabel publik kini ber-RLS kecuali `schema_migrasi`, yang tertutup total bagi `ktu_app`. Migrasi: 014 (pembelian, vendor, karyawan), 015 (akun, sesi, percobaan login, peran, penugasan, persetujuan, data induk, insentif, baris stok/SJ, penomoran), 016 (izin per penugasan untuk stok & SJ; fungsi DEFINER `search_path = public, pg_temp`), 017 (presisi izin+site; maker-checker di database). Diuji lewat SQL langsung per peran | **Rendah** (dari Tinggi) | Lihat §4.1 untuk batas model ancaman & sisa risiko |
| R2 | Audit ditulis langsung oleh akun aplikasi; belum ada fungsi pencatat + peran `audit_penulis`/`audit_pembaca` dan rantai hash seperti usulan arsitektur §8.1 | Sedang | Fungsi pencatat `SECURITY DEFINER`, cabut INSERT langsung, tambah hash berantai |
| R3 | **Sebagian ditutup (015).** Hash & secret tidak terbaca lewat kueri biasa (hak kolom dicabut, juga untuk Admin). Sisa: `auth_kredensial(login_id)` tetap mengembalikan hash untuk SATU ID login persis, karena verifikasi argon2 berjalan di Node. Siapa pun yang memegang kredensial `ktu_app` bisa mengambil hash per ID login yang ia ketahui | Rendah–Sedang | Opsional: peran database terpisah khusus proses masuk, atau verifikasi argon2 di dalam database (ekstensi), atau layanan autentikasi terpisah |
| R4 | Keputusan KTU pending yang memengaruhi perilaku: Q-INC (tarif, rumus, identitas driver, batas koreksi, kunci periode), Q-INV-3, Q-INV-4, Q-PO-1, Q-PO-3, Q-PO-5, Q-DIST-1/2/3, Q-EMP-1/3, Q-ROLE-1/2, Q-SEC-3 | Tinggi (bisnis) | Diisi lewat Pengaturan / penugasan setelah KTU memutuskan; tidak diisi asumsi |
| R5 | Aturan yang ditetapkan tim pengembang dan perlu konfirmasi KTU: periode insentif tidak boleh tumpang tindih; penutupan diajukan setelah periode berakhir; penutupan ditahan selama ada koreksi menunggu | Rendah | Konfirmasi KTU |
| R7 | **Selesai (9 Des).** Repo git lokal di folder proyek, branch `main`, **tanpa remote**. Commit pertama `ddc22e4` "chore: initialize KTU-OMS repository" (227 berkas, identitas lokal `KTU OMS Development`), dibuat lewat hook tanpa `--no-verify`. HEAD diperiksa: tanpa `.env.local`, data database, dump, workbook, atau kunci; logo identik dengan asli. Hook `.githooks/pre-commit` lulus 12/12 kasus uji (bug salah-tolak saat `.env.local` ada tanpa kebocoran ditemukan saat commit pertama dan diperbaiki tanpa melonggarkan aturan) | Rendah | Remote privat (bila nanti diizinkan) & cadangan repo di luar mesin ini belum ada |
| R8 | Halaman internal tidak memakai `loading.tsx`: di Next 16 batas Suspense membuat `notFound()` menjawab HTTP 200 (soft-404). Diganti penanda memuat pada tautan menu (`useLinkStatus`); tombol/tautan lain belum punya penanda memuat sendiri | Rendah (UX) | Bila kelak dibutuhkan kerangka memuat: pasang `<Suspense>` di dalam halaman setelah pemeriksaan keberadaan data, bukan di tingkat segmen |
| R9 | Peringatan perubahan belum disimpan hanya menjaga tutup/muat ulang tab (`beforeunload`). Pindah halaman lewat menu aplikasi (navigasi klien) **tidak** diperingatkan | Rendah (UX) | Penjaga navigasi klien bila UAT memintanya |
| R6 | Satu kali timeout pada regresi browser saat server dev mengompilasi ulang (lulus pada percobaan ulang) | Rendah | Pantau; jalankan regresi pada build produksi di staging |


### 4.1 Batas & sisa risiko RLS (jujur, bukan klaim "aman sepenuhnya")

- **Model ancaman.** RLS adalah lapis kedua terhadap **bug di lapis aplikasi** (izin terlewat, kueri salah). Identitas (`app.user_id`) dipasang aplikasi setelah sesi diverifikasi. Siapa pun yang mencuri kredensial `ktu_app` bisa mengisi identitas siapa saja; perlindungannya adalah kerahasiaan kredensial, jaringan database privat, dan pemantauan, bukan RLS.
- **Pengecualian RLS: `schema_migrasi`.** Hanya dipakai pemilik skema saat migrasi. `ktu_app` tidak punya hak SELECT/INSERT/UPDATE/DELETE sama sekali (diuji). Risiko: tidak ada bagi akun aplikasi.
- **View `pengguna_nama`** (id, login_id, nama, karyawan_id, aktif) sengaja terlihat oleh semua pengguna yang sudah masuk, karena dipakai untuk menampilkan "dibuat/diputus oleh" di semua modul. Peran dasar, status MFA, dan kunci akun **tidak** ada di view ini.
- **Data induk** (barang, site, gudang, satuan, kategori) terbaca oleh semua pengguna yang sudah masuk (L1/L2, dipakai formulir). Penulisan hanya `master.kelola`.
- **Ledger stok** terbaca oleh pemegang `master.lihat` dalam cakupannya (detail barang & daftar gudang menampilkan saldo). Perilaku ini sudah ada sebelumnya dan dipertahankan; mempersempitnya adalah keputusan bisnis.
- **Fungsi masuk sebelum identitas:**
  - `auth_kredensial` mengembalikan hash untuk satu ID login persis (lihat R3);
  - `auth_akun_gagal` hanya bisa menambah hitungan gagal (bisa dipakai untuk mengunci akun orang lain jika `ktu_app` bocor; sama seperti sebelumnya);
  - `auth_hapus_sesi` membutuhkan hash token yang hanya diketahui pemegang cookie.
- **Periode insentif:** perubahan langsung pada `insentif_periode` ditolak oleh trigger penutupan **dan** oleh RLS. Uji tidak bisa membedakan lapis mana yang menolak lebih dulu; keduanya aktif.
- **Hak `TEMP`/`CREATE`** untuk `ktu_app` saat ini tidak ada (diperiksa). Fungsi DEFINER juga dikunci ke `public, pg_temp` agar tetap aman jika hak database di server lain berbeda.

---

## 5. Pekerjaan sebelum siap produksi

Urutan prioritas lengkap (P0–P3, dipisah UAT vs produksi) ada di `docs/PROJECT_COMPLETION_AUDIT.md` §4. Daftar di bawah dipertahankan sebagai ringkasan.

1. Kendali versi (R7). Tutup R2 dan sisa R3 (lihat §4). Terapkan migrasi 014–017 dan uji SQL per peran di staging dengan hak database yang sama seperti produksi (termasuk memastikan `ktu_app` tanpa TEMP/CREATE).
2. Keputusan KTU untuk semua butir R4 dan R5; penyetuju resmi per jenis dokumen (penugasan demo saat ini hanya contoh).
3. Fitur yang belum dibuat: notifikasi, lampiran dokumen pendukung (surat jalan/PO), timesheet; perhitungan insentif setelah Q-INC divalidasi.
4. Dokumen tahap berikutnya yang belum diotorisasi: DATABASE_SCHEMA, ERD, SECURITY_POLICY, BACKUP_AND_RECOVERY, DATA_IMPORT_GUIDE, DEPLOYMENT_GUIDE, TESTING_PLAN.
5. Infrastruktur (butuh persetujuan terpisah): hosting & database privat, HTTPS, manajemen rahasia, backup terenkripsi + uji pemulihan, pemantauan, prosedur insiden, staging terpisah.
6. Penyiapan Admin awal lewat proses satu kali yang aman; tidak memakai akun demo.
7. Impor data KTU asli (setelah persetujuan) dengan peninjauan karantina.
8. Uji keamanan Fase 5 di staging (termasuk uji penetrasi) dan UAT oleh pengguna KTU, pelatihan.

---

## 6. Data uji di database development

Semua sintetis dan tidak dihapus: akun `*.demo`, barang/stok `UJI-*` & `SA-CONTOH/*`, ritase & koreksi `UJI-KOR-*`/`UJI-PER-*`, periode satu hari `UJI-P-*` (sebagian ditutup), batch impor uji, data reset formulir `UJI-RESET-*`, satu PO contoh (Purchasing → Gudang Pusat, `Vendor Contoh Sejahtera`; sejak uji persetujuan 9 Des berstatus **Terbit**, disetujui `manajemen.demo`), PO kedua `PO-2026-00002` (dibuat `beli.demo` lewat `buat-po-ui.ts` pada 9 Des malam, disetujui `manajemen.demo` lewat `putus-po-ui.ts`; berstatus **Terbit**), akun uji `uji.rlsui*` (3 Karyawan, dua di antaranya dari percobaan skrip yang terhenti di tengah) dan `uji.rlsmgr*` (1 Manajemen dengan MFA aktif), percobaan login gagal dari skrip akun. Pengaturan pending di development tetap bernilai awal (Sementara).

---

## 7. Hasil uji R1 tahap 2 (9 Des 2026, setelah migrasi 015–017)

| Pemeriksaan | Hasil |
|---|---|
| `npx vitest run` | 214/214 lulus (17 berkas) |
| `npx tsc --noEmit`, `npx eslint .` | Bersih |
| `npx next build` | Berhasil, 47 halaman |
| Regresi browser 7 peran × 35 rute × desktop & HP | 0 temuan |
| `koreksi-ritase-mgr` / `periode-ui` / `kirim-ganda-ui` / `reset-ui` / `insentif-ui` / `batas-ui` | 10 / 14 / 9 / 10 / 15 / 11 lulus, 0 gagal |
| `po-rls-ui` (PO per peran) | 5 lulus |
| `akun-rls-ui` (akun, password, keluar, MFA) | 15 lulus |
| `putus-po-ui` (persetujuan PO setelah maker-checker database) | 5 lulus |
| Build produksi lokal (port 3100, dihentikan setelah uji): CSP, HSTS, cookie `Secure`; CSRF Origin asing | Lulus; data uji CSRF tidak tercipta |
| Audit konsistensi (17 pemeriksaan) | 0 temuan |
| Katalog database | Semua tabel publik ber-RLS kecuali `schema_migrasi` (tanpa hak `ktu_app`); semua fungsi SECURITY DEFINER tanpa hak PUBLIC dan `search_path = public, pg_temp` |

Skrip browser kini ada di `tests/browser/` (lihat README di sana). Skrip membaca kredensial dari `.env.local` saat dijalankan; tidak ada kredensial di berkasnya.

---

## 8. Persiapan staging Vercel + Supabase (9 Des 2026)

Belum ada infrastruktur eksternal yang dibuat. Rincian arsitektur, variabel lingkungan, hambatan Vercel, langkah manual
pemilik proyek, dan hasil uji lengkap: **`docs/STAGING_VERCEL_SUPABASE.md`**.

Perubahan:
- Migrasi **018** `pengerasan_hosting`: cabut EXECUTE PUBLIC dari semua fungsi aplikasi (sebelumnya 11 fungsi non-DEFINER
  masih terbuka untuk PUBLIC → di Supabase berarti peran `anon`/`authenticated`), beri ke `ktu_app` saja; hak bawaan
  baru tertutup; RLS di `schema_migrasi`. Hak `ktu_app` tidak berubah (dibuktikan paritas RLS & sidik hak).
- `src/lib/db.ts`: `DATABASE_POOL_MAX`, `DATABASE_SSL_CA` (TLS terverifikasi, tanpa opsi mematikan verifikasi).
- Gerbang staging (`src/lib/gerbang.ts`, `src/proxy.ts`): HTTP Basic gagal-tertutup bila `KTU_LINGKUNGAN=staging`,
  `X-Robots-Tag: noindex`; matcher proxy tidak lagi mengecualikan prefetch (header prefetch bisa dipalsukan).
- Batas unggah impor 5 → **4 MB** (batas badan permintaan Vercel 4,5 MB).
- Seed sintetis ditolak bila `KTU_LINGKUNGAN=production`.
- Skrip `scripts/staging/*`, `vercel.json` (region sin1), `engines.node` 24.x; hook pre-commit juga memeriksa nilai
  `.env.staging.local`.
- Uji browser dapat diarahkan ke target lain (`KTU_UJI_ENV_FILE`, `KTU_UJI_URL`); uji baru `gerbang-ui.ts`, `prefetch-api-ui.ts`.

Bug yang ditemukan & diperbaiki:
- **B-PREFETCH** — tombol CSV `/stok` memakai `<Link>`; di build produksi `/api/ekspor/stok` di-prefetch dan menggantung
  (regresi-ui timeout `networkidle`). Diperbaiki ke `<a download>`; uji `prefetch-api-ui.ts`.
- **B-PERSETUJUAN** (putaran sebelumnya, commit `0fcb93c`) — tab status mengirim `?status=` tetapi halaman membaca `?jenis=`.

Perubahan ekspektasi uji (dicatat sesuai aturan, bukan untuk meloloskan):
- `rls-r1.test.ts`: "satu-satunya tabel tanpa RLS = schema_migrasi" → "tidak ada tabel tanpa RLS" (018 sengaja
  menyalakannya; aturan menjadi lebih ketat) + uji baru "tidak ada fungsi aplikasi untuk PUBLIC".
- `impor-berkas.test.ts`: batas 5 MB → 4 MB (keputusan batas platform, bukan penyesuaian hasil).
- `po-rls-ui.ts`: nama vendor dibaca dari database, bukan nama tetap — sebelumnya cek "Gudang tidak melihat vendor"
  bisa lulus tanpa arti di database lain. `kirim-ganda-ui.ts`/`po-rls-ui.ts`: prasyarat data tak ada → TIDAK DIUJI (bukan crash).

TIDAK DIUJI / terbuka:
- TLS ke Supabase, user Supavisor `ktu_app.<ref>`, latensi region — hanya di Supabase asli.
- Backup/restore `pg_dump` lokal — alat tidak tersedia di mesin ini; restore Supabase = langkah manual.
- `bersih-ui.ts` (dibatasi 1×/jam), tampilan `error.tsx` di browser.
- Gagal-tertutup gerbang (503) hanya di unit test (menjalankan server kedua di latar ditolak izin sesi).

Dev: akun `admin.lokal` (Admin, wajib ganti password + MFA) dibuat lewat layanan resmi untuk pemilik proyek — **hanya
di database lokal**, tidak ikut ke staging (staging hanya berisi seed `*.demo`).

