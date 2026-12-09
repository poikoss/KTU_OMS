// Opsi koneksi database terkelola: TLS dengan verifikasi sertifikat, parameter ssl di URL tidak menimpa.
import { describe, expect, it } from "vitest";
import { opsiKoneksi } from "../../src/lib/db";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIBsintetis\n-----END CERTIFICATE-----\n";
const URL_UJI = "postgres://ktu_app:x@db.contoh.invalid:6543/postgres?sslmode=disable";

describe("opsiKoneksi", () => {
  it("lokal: tanpa CA → tanpa ssl, pool bawaan 10", () => {
    const o = opsiKoneksi({}, "postgres://u:p@127.0.0.1:5432/db");
    expect(o).toMatchObject({ max: 10 });
    expect("ssl" in o).toBe(false);
  });
  it("dengan CA (PEM atau base64): verifikasi wajib dan sslmode di URL dibuang", () => {
    for (const ca of [PEM, Buffer.from(PEM).toString("base64")]) {
      const o = opsiKoneksi({ DATABASE_SSL_CA: ca, DATABASE_POOL_MAX: "2" }, URL_UJI);
      expect(o.ssl).toEqual({ ca: PEM.trim(), rejectUnauthorized: true });
      expect(o.max).toBe(2);
      expect(o.connectionString).not.toMatch(/ssl/);
    }
  });
  it("menolak nilai yang salah", () => {
    expect(() => opsiKoneksi({ DATABASE_POOL_MAX: "0" }, URL_UJI)).toThrow();
    expect(() => opsiKoneksi({ DATABASE_POOL_MAX: "abc" }, URL_UJI)).toThrow();
    expect(() => opsiKoneksi({ DATABASE_SSL_CA: "bukan sertifikat" }, URL_UJI)).toThrow(/PEM/);
  });
});
