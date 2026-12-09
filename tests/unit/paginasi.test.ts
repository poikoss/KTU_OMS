import { describe, expect, it } from "vitest";
import { batasHal, nomorHal, PER_DAFTAR, totalDari } from "../../src/lib/paginasi";

describe("paginasi daftar dokumen", () => {
  it("nomorHal selalu bilangan bulat 1..10000 (aman untuk SQL)", () => {
    expect(nomorHal(undefined)).toBe(1);
    expect(nomorHal("3")).toBe(3);
    expect(nomorHal("0")).toBe(1);
    expect(nomorHal("-5")).toBe(1);
    expect(nomorHal("abc")).toBe(1);
    expect(nomorHal("1; DROP TABLE pr")).toBe(1);
    expect(nomorHal("99999999")).toBe(10000);
  });
  it("batasHal: tanpa halaman memakai batas lama; dengan halaman memakai offset", () => {
    expect(batasHal(undefined, 300)).toBe("LIMIT 300");
    expect(batasHal(1, 300)).toBe(`LIMIT ${PER_DAFTAR} OFFSET 0`);
    expect(batasHal(3, 300)).toBe(`LIMIT ${PER_DAFTAR} OFFSET ${2 * PER_DAFTAR}`);
  });
  it("totalDari membaca total_baris atau 0", () => {
    expect(totalDari([])).toBe(0);
    expect(totalDari([{ total_baris: "120" }])).toBe(120);
  });
});
