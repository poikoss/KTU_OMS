// npm run db — menjalankan PostgreSQL lokal di latar depan. Tekan Ctrl+C untuk berhenti.
import { loadEnv } from "./env";
loadEnv();
import { localPg } from "./pg-local";

async function main() {
  const pg = localPg();
  await pg.start();
  console.log(`PostgreSQL lokal berjalan di 127.0.0.1:${process.env.PG_PORT}. Ctrl+C untuk berhenti.`);
  const stop = async () => { await pg.stop(); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setInterval(() => {}, 1 << 30);
}
main().catch((e) => { console.error(e); process.exit(1); });
