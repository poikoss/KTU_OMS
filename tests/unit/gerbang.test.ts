// Gerbang staging: gagal-tertutup, hanya kredensial yang benar yang lolos, nonaktif di luar staging.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { periksaGerbang } from "../../src/lib/gerbang";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const env = { KTU_LINGKUNGAN: "staging", STAGING_GERBANG_USER: "tim-ktu", STAGING_GERBANG_SHA256: hash("rahasia-uji-sintetis") };
const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`;

describe("Gerbang staging", () => {
  it("nonaktif di development/production", async () => {
    expect(await periksaGerbang(null, { KTU_LINGKUNGAN: "development" })).toEqual({ lolos: true });
    expect(await periksaGerbang(null, {})).toEqual({ lolos: true });
  });
  it("gagal-tertutup bila staging tetapi belum dikonfigurasi", async () => {
    expect(await periksaGerbang(basic("a", "b"), { KTU_LINGKUNGAN: "staging" })).toMatchObject({ lolos: false, status: 503 });
    expect(await periksaGerbang(basic("tim-ktu", "x"), { ...env, STAGING_GERBANG_SHA256: "bukan-hash" })).toMatchObject({ lolos: false, status: 503 });
  });
  it("menolak tanpa header, header rusak, user/password salah", async () => {
    for (const h of [null, "Bearer abc", "Basic !!!", basic("tim-ktu", "salah"), basic("orang-lain", "rahasia-uji-sintetis"), basic("", "")]) {
      expect(await periksaGerbang(h, env)).toMatchObject({ lolos: false, status: 401 });
    }
  });
  it("meloloskan kredensial yang benar (password boleh mengandung titik dua)", async () => {
    expect(await periksaGerbang(basic("tim-ktu", "rahasia-uji-sintetis"), env)).toEqual({ lolos: true });
    const e2 = { ...env, STAGING_GERBANG_SHA256: hash("a:b:c") };
    expect(await periksaGerbang(basic("tim-ktu", "a:b:c"), e2)).toEqual({ lolos: true });
  });
});
