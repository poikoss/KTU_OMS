# Migrasi Staging — Vercel + Supabase

Status: **persiapan lokal selesai dan tervalidasi**. Belum ada infrastruktur eksternal yang dibuat (repo GitHub,
project Supabase, project Vercel). Semua langkah akun di §8 dilakukan pemilik proyek.

Lingkungan target: **staging internal** (bukan production). Data: **sintetis saja**.

---

## 1. Arsitektur

```
Browser tim KTU
   │  HTTPS
   ▼
Vercel (region sin1)  ── Deployment Protection (Vercel) + Gerbang staging HTTP Basic (aplikasi)
   │  Next.js 16 (Node runtime, server actions)  → login aplikasi (Argon2) → MFA TOTP (Admin/Manajemen)
   │  TLS terverifikasi CA Supabase
   ▼
Supabase Postgres 17 — Supavisor mode TRANSAKSI (6543), user ktu_app.<ref>
   └─ RLS + trigger + maker-checker + audit (sama persis dengan lokal; 18 migrasi)
```

- **Autentikasi tetap milik KTU-OMS** (Argon2id, sesi di tabel `sesi`, TOTP terenkripsi AES-256-GCM).
  Supabase Auth **tidak dipakai**: tidak ada masalah kompatibilitas yang mengharuskan penggantian, dan penggantian
  akan memutus RLS (`app.user_id`), audit, dan maker-checker yang sudah teruji.
- **Supabase Data API (PostgREST/GraphQL) tidak dipakai aplikasi.** Kunci `anon`/`service_role` **tidak diperlukan**
  dan tidak boleh dimasukkan ke Vercel. Peran `anon`/`authenticated` diverifikasi tidak punya hak apa pun
  (migrasi 018 + cek otomatis). Disarankan mematikan Data API di dashboard (§8).
- Aplikasi hanya terhubung sebagai `ktu_app` (NOSUPERUSER, NOBYPASSRLS). `ktu_owner` hanya untuk migrasi.
  Peran `postgres` Supabase hanya untuk bootstrap peran (`staging:siapkan`).

## 2. Inventaris (Fase 1)

| Objek | Jumlah | Catatan |
|---|---|---|
| Migrasi | 18 (`001`–`018`) | 018 baru: pengerasan untuk DB terkelola, tanpa mengubah hak `ktu_app` |
| Tabel | 49 | RLS aktif di **semua** tabel (termasuk `schema_migrasi` sejak 018) |
| View | 2 | `stok_saldo` (security_invoker), `pengguna_nama` (security_barrier, sengaja berjalan sebagai pemilik; hanya id/nama) |
| Kebijakan RLS | 107 | |
| Fungsi aplikasi | 39 | 28 SECURITY DEFINER, semuanya `SET search_path` |
| Trigger | 26 | kekekalan audit/stok/persetujuan/ritase, kunci periode, kode tetap |
| Foreign key / CHECK / indeks | 109 / 60 / 100 | |
| Enum | 0 | status memakai CHECK |
| Ekstensi | `pgcrypto` | tidak dipakai di SQL aplikasi (UUID memakai `gen_random_uuid()` bawaan PG13+). Di Supabase sudah ada di skema `extensions` |
| Peran DB | `ktu_owner`, `ktu_app` | |

**Data lokal:** database pengembangan `ktu_oms` berisi data sintetis + sisa uji (akun `*.demo`, `uji.*`, `admin.lokal`,
log audit ribuan baris). **Tidak dimigrasikan.** Staging diisi ulang dari `scripts/seed.ts` (bersih, berulang).
Tidak ada data KTU/IKN asli di repositori maupun di database lokal (dicek: akun `*.demo`, barang `DEMO-*`,
karyawan berstatus `Contoh`, vendor/site berlabel "Contoh").

## 3. Hambatan Vercel & penyelesaiannya

| # | Hambatan | Penyelesaian |
|---|---|---|
| V1 | Badan permintaan fungsi Vercel maks **4,5 MB**; unggah impor sebelumnya 5 MB | Batas unggah diturunkan ke **4 MB** di semua lingkungan (`MAKS_UKURAN`), `bodySizeLimit` 4.5mb, teks halaman mengikuti konstanta |
| V2 | Serverless: banyak instance × pool 10 bisa menghabiskan koneksi DB | `DATABASE_POOL_MAX` (saran 3) + Supavisor **mode transaksi**. Pola aplikasi aman untuk mode transaksi: semua kueri di dalam `BEGIN…COMMIT`, `set_config(...,true)` lokal-transaksi, tanpa `LISTEN`/advisory lock sesi/prepared statement bernama |
| V3 | TLS ke Supabase: CA Supabase bukan CA publik | `DATABASE_SSL_CA` (PEM/base64) → TLS **dengan verifikasi**; parameter `ssl*` di URL dibuang agar tidak menimpa. Tidak ada opsi mematikan verifikasi |
| V4 | Filesystem read-only | Tidak ada penulisan berkas di `src/`; unggahan disimpan di DB (`impor_batch.file_asli`, bytea) |
| V5 | Proses latar/terjadwal | Tidak ada cron. Pembersihan `kunci_aksi` berjalan lewat `after()` (didukung Vercel, `waitUntil`) dan dibatasi 1×/jam di DB |
| V6 | Modul native `@node-rs/argon2` | Biner `linux-x64-gnu` ada di `package-lock.json`; `serverExternalPackages` sudah diatur |
| V7 | Respons fungsi maks 4,5 MB | Unduh berkas asli impor ≤ 4 MB (V1). Ekspor laporan besar: **risiko**, belum diuji dengan data besar |
| V8 | IP klien | `x-forwarded-for` diisi Vercel; dipakai untuk pembatasan login |
| V9 | Header prefetch bisa dipalsukan | Matcher proxy tidak lagi mengecualikan prefetch (kalau tidak, gerbang staging bisa dilewati) |

## 4. Variabel lingkungan

Semua **sisi server**. Tidak ada `NEXT_PUBLIC_*` (tidak ada yang dikirim ke browser).

| Nama | Lokal | Vercel staging (scope Production) | Vercel Preview | Keterangan |
|---|---|---|---|---|
| `DATABASE_URL` | opsional | **wajib** — `ktu_app.<ref>` @ pooler:6543, db `postgres` | **jangan diisi** | rahasia |
| `DATABASE_SSL_CA` | – | **wajib** — isi sertifikat CA Supabase (PEM atau base64) | – | bukan rahasia, tetap simpan di env |
| `DATABASE_POOL_MAX` | – (10) | `3` | – | |
| `MFA_ENC_KEY` | dari setup | **wajib** — 32 byte base64, **berbeda** dari lokal | – | rahasia; jika hilang semua MFA harus didaftar ulang |
| `KTU_LINGKUNGAN` | – | `staging` | `preview` | `staging` mengaktifkan gerbang (gagal-tertutup) + `noindex`; `production` menolak seed sintetis |
| `STAGING_GERBANG_USER` | – | **wajib** | – | |
| `STAGING_GERBANG_SHA256` | – | **wajib** | – | hash SHA-256 password gerbang; password asli tidak disimpan di Vercel |
| `PG_PORT`, `PG_DATABASE`, `KTU_*_PASSWORD`, `PG_SUPERUSER_PASSWORD`, `DEMO_PASSWORD` | dari setup | **jangan diisi** | – | hanya lokal/skrip |

Berkas lokal `.env.staging.local` (dibuat `npm run staging:rahasia`, chmod 600, di-.gitignore, ditolak hook
pre-commit) menyimpan rahasia staging. **Jangan ditempel ke chat/tiket.**

**Isolasi lingkungan:** development = PostgreSQL lokal (`127.0.0.1`), staging = project Supabase sendiri,
Preview Vercel = **tanpa** `DATABASE_URL` (build tetap jalan; halaman yang butuh DB gagal aman) atau project
Supabase terpisah bila kelak dibutuhkan. Production belum ada; kelak project Supabase & Vercel **terpisah**, kunci
MFA berbeda, dan `KTU_LINGKUNGAN=production` (seed sintetis ditolak).

## 5. Skrip

| Perintah | Fungsi |
|---|---|
| `npm run staging:rahasia` | membuat `.env.staging.local` berisi rahasia acak (tidak menimpa, tidak mencetak nilai) |
| `npm run staging:siapkan -- --konfirmasi-ref <ref>` | **identitas target wajib dikonfirmasi** (ref harus sama dengan berkas env; menampilkan host/ref/versi/isi skema dulu; menolak skema berisi tabel asing; `--periksa-saja` tanpa perubahan). Lalu bootstrap peran `ktu_owner`/`ktu_app` (tanpa atribut istimewa) → 18 migrasi → seed sintetis. Berulang & aman; menolak port DB pengembangan lokal; TLS wajib untuk host non-lokal |
| `npm run staging:verifikasi -- --rujukan <db>` | 19 cek: migrasi, atribut peran, RLS semua tabel, hak `anon`/`authenticated`/PUBLIC, `search_path` definer, kredensial tertutup, constraint valid, 109 FK tanpa yatim, data sintetis saja, pengaturan SEMENTARA, sidik skema identik dengan rujukan lokal, jumlah baris, **paritas RLS 7 akun demo × 50 tabel/view**, TLS terverifikasi |
| `npx tsx scripts/staging/simulasi-supabase.ts …` | klaster lokal yang meniru susunan Supabase (peran `postgres` non-superuser, `anon`/`authenticated`/`service_role`, pgcrypto di `extensions`, default privileges) untuk uji tanpa infrastruktur |
| `KTU_UJI_ENV_FILE=… KTU_UJI_URL=… npx tsx tests/browser/<uji>.ts` | menjalankan uji browser terhadap target lain (simulasi/staging) |
| `tests/browser/gerbang-ui.ts` | uji gerbang staging (penolakan, upaya bypass, alur login+MFA di belakang gerbang) |

## 6. Hasil validasi lokal (9 Des 2026)

Target uji: klaster **PostgreSQL 17.12** lokal yang meniru susunan Supabase (`simulasi-supabase.ts`), aplikasi
**build produksi** (`next start`) terhubung sebagai `ktu_app`. Rujukan: `ktu_oms_rujukan` (PG 18 lokal, migrasi+seed bersih).

| Pemeriksaan | Hasil |
|---|---|
| `staging:siapkan` (bootstrap peran → 18 migrasi → seed) | LULUS — semua migrasi berjalan tanpa ubahan di PG 17 sebagai `ktu_owner` non-superuser |
| `staging:verifikasi` pada staging segar | **18 LULUS, 0 GAGAL, 1 TIDAK DIUJI** (TLS: hanya di Supabase asli) |
| Kontrol negatif verifikasi (fungsi dibuka ke PUBLIC + RLS `vendor` dimatikan) | 6 GAGAL terdeteksi (RLS, anon, authenticated, PUBLIC, sidik skema, paritas RLS); setelah dipulihkan kembali 18 LULUS |
| Sidik skema staging vs rujukan | identik (tabel, kolom, constraint, indeks, 107 kebijakan, 39 fungsi, 26 trigger, view, hak `ktu_app`) |
| Paritas RLS 7 akun demo × 50 tabel/view | identik dengan rujukan |
| Gerbang staging (`gerbang-ui.ts`) | **12/12 LULUS** — 401 tanpa kredensial / salah / header prefetch palsu / RSC / API; login+MFA+navigasi di belakang gerbang; `noindex`; CSP tetap. Gagal-tertutup (503) dibuktikan di unit test |
| Maker-checker PO (`buat-po-ui` + `putus-po-ui`) | **8/8 LULUS** — pembuat tidak dapat tombol setujui, SQL setujui-sendiri ditolak RLS, Manajemen menyetujui → TERBIT, jejak tercatat |
| `po-rls-ui`, `akun-rls-ui`, `persetujuan-ui`, `beranda-ui`, `insentif-ui`, `koreksi-ritase-ui`, `reset-ui`, `jaga-ui`, `id-salah-ui` | 5 + 15 + 5 + 11 + 15 + 10 + 10 + 6 + 1 LULUS |
| `kirim-ganda-ui` | 6 LULUS, 1 TIDAK DIUJI (butuh satuan uji `UIA*` yang hanya ada di DB dev) |
| `regresi-ui` (7 peran × desktop & HP) | **0 temuan** (setelah perbaikan prefetch, lihat bawah) |
| `tautan-ui` (7 peran) | LULUS, tanpa 404/500 |
| `probe-prod` / `probe-csrf` / `probe-http` | 4 / 2 / 19 LULUS |
| `prefetch-api-ui` (baru) | LULUS di build produksi (56 prefetch diamati, 0 ke `/api`) |

**Temuan saat validasi:** tombol CSV di `/stok` memakai `<Link>` → di build produksi router mem-prefetch
`/api/ekspor/stok`; permintaan itu menggantung (halaman tidak pernah "idle") dan berisiko menjalankan ekspor di latar.
Diperbaiki menjadi `<a download>` (sama seperti Laporan/Riwayat) + uji regresi `prefetch-api-ui.ts`. Tidak terlihat
di dev server karena dev tidak melakukan prefetch.

Setelah semua uji browser, `staging:verifikasi` menunjukkan 15 LULUS + 3 GAGAL **yang diharapkan**: uji menambah data
sintetis (PO, ritase, akun `uji.rlsui*`), sehingga jumlah baris & "hanya akun *.demo" berbeda dari seed segar.
Cek skema dan keamanan tetap LULUS. Verifikasi jumlah baris ditujukan untuk staging yang baru diisi.

## 7. Backup & restore

- **Staging berisi data sintetis**; pemulihan utama = `staging:siapkan` pada database kosong (berulang, teruji).
- Supabase: backup harian otomatis (paket Pro: PITR opsional). **Uji restore di Supabase = langkah manual** (§8).
- Lokal: `pg_dump`/`pg_restore` **tidak tersedia** di mesin ini (tidak ada Docker/psql/pg_dump) →
  **TIDAK DIUJI**. Jangan memasang alat sistem tanpa persetujuan.

## 8. Langkah manual pemilik proyek (urut)

1. **GitHub**: repo **private**; aktifkan secret scanning & push protection; branch `main` terlindungi.
2. **Supabase**: project baru khusus staging, region **ap-southeast-1 (Singapore)**, Postgres 17, password DB kuat.
   - Settings → API: **matikan Data API** (atau kosongkan "Exposed schemas"). Jangan bagikan kunci `service_role`.
   - Settings → Database → Network restrictions: batasi IP bila memungkinkan; SSL enforcement **ON**.
   - Unduh **CA certificate** → simpan di luar repo, isi `STAGING_DB_SSL_CA_FILE`.
3. Di mesin lokal: `npm run staging:rahasia`, lalu isi `STAGING_ADMIN_URL` (session pooler, user `postgres.<ref>`),
   `STAGING_DB_HOST`, `STAGING_DB_USER_SUFFIX=.<ref>` **langsung di berkas** (bukan di chat).
4. `npm run staging:siapkan -- --konfirmasi-ref <ref> --periksa-saja` → cocokkan host/ref/versi dengan dashboard →
   `npm run staging:siapkan -- --konfirmasi-ref <ref>` → `npm run staging:verifikasi` (harus 0 GAGAL; cek TLS harus LULUS).
5. **Vercel**: import repo, framework Next.js, Node 24, region `sin1` (dari `vercel.json`).
   - Env (scope **Production** saja): `DATABASE_URL` (ktu_app.<ref> @ :6543), `DATABASE_SSL_CA`, `DATABASE_POOL_MAX=3`,
     `MFA_ENC_KEY`, `KTU_LINGKUNGAN=staging`, `STAGING_GERBANG_USER`, `STAGING_GERBANG_SHA256` — tandai **Sensitive**.
   - Scope **Preview**: hanya `KTU_LINGKUNGAN=preview` (tanpa DB).
   - Settings → Deployment Protection: **Vercel Authentication** untuk semua deployment (lapis pertama).
6. **Sebelum dibagikan ke tim**: jalankan `tests/browser/gerbang-ui.ts` ke URL staging (tanpa kredensial → 401),
   login semua 7 akun demo, ubah password demo & daftar ulang MFA bila perlu.
7. Uji restore di Supabase (Database → Backups) ke project uji terpisah, lalu `staging:verifikasi`.

## 9. Yang belum / risiko

- Cek TLS, Supavisor user `ktu_app.<ref>`, dan kinerja region hanya bisa diuji di Supabase asli.
- Ekspor laporan > 4,5 MB akan ditolak Vercel (V7) — perlu paginasi/streaming bila data nyata besar.
- `pg_dump` restore drill lokal TIDAK DIUJI (alat tidak tersedia).
- Keputusan KTU yang menunggu (Q-INC, Q-INV-4, dll.) tetap SEMENTARA; staging tidak mengubahnya.

## 10. Paket & biaya (perlu keputusan pemilik proyek)

- **Vercel Hobby hanya untuk penggunaan non-komersial**; aplikasi internal perusahaan → **Vercel Pro** (berbayar per anggota tim).
- Perlindungan bawaan Vercel ("Vercel Authentication", Standard Protection) tidak melindungi domain production
  project; perlindungan semua deployment adalah fitur tambahan berbayar. Karena itu **gerbang staging aplikasi
  (gagal-tertutup) adalah lapis wajib**, bukan pengganti opsional.
- **Supabase Free**: project dijeda setelah ±1 minggu tanpa aktivitas, tanpa backup harian yang bisa dipulihkan
  sendiri. **Supabase Pro**: backup harian, tidak dijeda (berbayar per bulan per organisasi + kompute).
- Harga pasti: lihat halaman harga resmi Vercel & Supabase saat mendaftar (dapat berubah).

## 11. Temuan saat persiapan (10 Des 2026)

- `staging:siapkan` dijalankan ulang gagal "permission denied to alter role": sejak PG16 peran `postgres` non-superuser
  tidak boleh menyebut `NOREPLICATION`/`NOBYPASSRLS` pada `ALTER ROLE`. Diperbaiki: ALTER hanya `LOGIN PASSWORD`;
  atribut (termasuk REPLICATION) tetap diperiksa dan skrip berhenti bila ada yang istimewa. Diuji di simulasi PG 17.
- Pengaman identitas diuji: tanpa `--konfirmasi-ref` ditolak, ref salah ditolak, `--periksa-saja` tanpa perubahan,
  database dengan tabel asing ditolak sebelum perubahan apa pun.
- Build Vercel tidak membutuhkan database: hanya `/_not-found`, `icon.png`, `manifest.webmanifest` yang dirender statis.

