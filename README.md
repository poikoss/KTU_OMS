# KTU-OMS

Aplikasi operasional internal (stok, distribusi, pembelian, persetujuan, insentif driver) untuk PT Karya Terang Utama.
Next.js 16 + PostgreSQL dengan Row Level Security.

> Repositori ini hanya berisi kode, migrasi, dan data **sintetis**. Workbook perusahaan, ekspor, dump database, dan rahasia
> tidak boleh masuk repositori (lihat `.gitignore` dan `.githooks/pre-commit`).

## Pengembangan lokal

```sh
npm ci
npm run setup      # .env.local (rahasia acak, izin 600), PostgreSQL lokal di .data/pg, migrasi, data sintetis
npm run db         # terminal 1: database lokal (127.0.0.1)
npm run dev        # terminal 2: http://127.0.0.1:3000
```

Akun demo dan cara mendapatkan kode MFA ditampilkan di akhir `npm run setup`.

## Pemeriksaan

```sh
npm test           # vitest: unit + integrasi (database uji ktu_oms_test, dibuat ulang setiap kali)
npm run typecheck
npm run lint
npm run build
```

Uji browser dan pemeriksaan konsistensi: `tests/browser/README.md`.

## Dokumen

- `docs/STATUS_IMPLEMENTASI.md`: status per modul, bug, risiko, hasil uji.
- `docs/PROJECT_COMPLETION_AUDIT.md`: persentase penyelesaian, kesiapan UAT/produksi, peta jalan.
- `db/migrations/`: skema & kebijakan keamanan (hanya ditambah, tidak diubah setelah diterapkan).
