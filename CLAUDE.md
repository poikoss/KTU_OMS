# Aturan kerja KTU-OMS

Berlaku untuk siapa pun (termasuk asisten AI) yang mengubah repositori ini.

## Data & rahasia
- Hanya data **sintetis**. Jangan memasukkan data KTU/IKN asli, workbook perusahaan, ekspor, atau dump database ke repositori.
- Jangan membaca, menampilkan, atau menyalin isi `.env.local`. Jangan menampilkan password, hash, secret MFA, atau token sesi.
- Jangan menghapus data uji di database development. Uji yang merusak (mis. mematikan trigger) hanya di `ktu_oms_test`.
- Pengaturan yang menunggu keputusan KTU tetap bernilai "Sementara"; jangan diisi asumsi.

## Git
- Tidak ada commit, push, remote, atau deploy tanpa izin eksplisit pemilik proyek per kesempatan.
- Hook `.githooks/pre-commit` wajib aktif (`git config core.hooksPath .githooks`). Jangan melewatinya (`--no-verify`).

## Database
- Migrasi di `db/migrations/` hanya ditambah dengan nomor baru; berkas yang sudah diterapkan tidak diubah.
- Jangan melemahkan RLS, maker-checker, MFA, atau perlindungan audit untuk menyederhanakan pekerjaan lain.
- Aplikasi memakai akun `ktu_app` (tunduk RLS). `ktu_owner`/superuser hanya untuk migrasi, setup, dan uji.

## Selesai berarti teruji
- Jangan menyatakan fitur selesai sebelum diuji sampai database.
- Sebelum melapor: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, dan uji browser yang relevan (`tests/browser/`).
- Perbarui `docs/STATUS_IMPLEMENTASI.md` berdasarkan hasil aktual.
