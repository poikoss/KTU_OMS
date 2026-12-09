// Rotasi rahasia staging: hanya nilai acak yang berganti; koneksi Supabase & baris lain utuh. Data sintetis saja.
// Fixture meniru templat staging:rahasia: variabel rahasia KOSONG (tidak ada nilai rahasia literal di repo) dan
// nilai non-rahasia memakai contoh netral, sesuai aturan .githooks/pre-commit.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { VAR_ACAK, rotasiIsi } from "../../scripts/staging/rahasia";

const CONTOH = [
  "# komentar contoh",
  "KTU_LINGKUNGAN=uji",
  "STAGING_DB_HOST=host.contoh.invalid",
  "STAGING_DB_USER_SUFFIX=.refcontoh",
  "STAGING_DB_PORT_SESI=1111",
  "STAGING_DB_PORT_TRANSAKSI=2222",
  "STAGING_DB_NAME=dbcontoh",
  "STAGING_DB_SSL_CA_FILE=/tmp/ca-contoh.crt",
  ...VAR_ACAK.map((k) => `${k}=`),
  "STAGING_GERBANG_USER=pengguna-contoh",
  "",
].join("\n");

const nilai = (isi: string, k: string) => isi.split("\n").find((l) => l.startsWith(`${k}=`))?.slice(k.length + 1);
const tanpaAcak = (t: string) => t.split("\n").filter((l) => !VAR_ACAK.some((k) => l.startsWith(`${k}=`)));

describe("rotasiIsi", () => {
  it("mengisi semua rahasia acak dengan nilai baru yang sah", () => {
    const baru = rotasiIsi(CONTOH);
    for (const k of VAR_ACAK) {
      expect(nilai(CONTOH, k)).toBe("");
      expect(nilai(baru, k)?.length ?? 0).toBeGreaterThanOrEqual(16);
    }
    const [, , kunciMfa, , pwGerbang, hashGerbang] = VAR_ACAK;
    expect(Buffer.from(nilai(baru, kunciMfa)!, "base64")).toHaveLength(32);
    expect(nilai(baru, hashGerbang)).toBe(createHash("sha256").update(nilai(baru, pwGerbang)!).digest("hex"));
    expect(nilai(baru, VAR_ACAK[0])).not.toBe(nilai(baru, VAR_ACAK[1]));
  });

  it("baris lain (koneksi Supabase, komentar, user gerbang) tetap sama persis", () => {
    const baru = rotasiIsi(CONTOH);
    expect(tanpaAcak(baru)).toEqual(tanpaAcak(CONTOH));
    expect(baru.split("\n")).toHaveLength(CONTOH.split("\n").length);
  });

  it("rotasi berulang selalu menghasilkan nilai berbeda", () => {
    const sekali = rotasiIsi(CONTOH);
    const dua = rotasiIsi(sekali);
    for (const k of VAR_ACAK) expect(nilai(dua, k)).not.toBe(nilai(sekali, k));
    expect(tanpaAcak(dua)).toEqual(tanpaAcak(CONTOH));
  });

  it("menolak berkas dengan variabel rahasia hilang atau ganda", () => {
    const [, kunciApp, , kunciDemo] = VAR_ACAK;
    const hilang = CONTOH.split("\n").filter((l) => !l.startsWith(kunciDemo)).join("\n");
    expect(() => rotasiIsi(hilang)).toThrow(new RegExp(`${kunciDemo}.*ditemukan 0`));
    expect(() => rotasiIsi(`${CONTOH}${kunciApp}=\n`)).toThrow(new RegExp(`${kunciApp}.*ditemukan 2`));
  });
});
