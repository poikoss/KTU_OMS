// Menjalankan pembersihan token formulir kedaluwarsa secara manual (atau dari penjadwal OS di server).
// Memakai akun aplikasi: akun ini hanya boleh memanggil fungsi bersihkan_kunci_aksi(), bukan DELETE langsung.
import { Client } from "pg";
import { dbUrl, loadEnv } from "./env";

async function main() {
  loadEnv();
  const db = new Client({ connectionString: dbUrl("app") });
  await db.connect();
  try {
    let total = 0;
    for (;;) {                     // per putaran maks. 10.000 baris; ulangi sampai habis
      const n = Number((await db.query("SELECT bersihkan_kunci_aksi() AS n")).rows[0].n);
      total += n;
      if (n < 10000) break;
    }
    console.log(`Token formulir kedaluwarsa dihapus: ${total}`);
  } finally {
    await db.end();
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
