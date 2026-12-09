import { describe, expect, it } from "vitest";
import { keCsv, selCsv } from "../../src/lib/csv";

describe("CSV", () => {
  it("diawali BOM, dipisah koma, baris diakhiri CRLF", () => {
    const s = keCsv([{ kunci: "a", judul: "A" }, { kunci: "b", judul: "B", jenis: "angka" }], [{ a: "x", b: 1.5 }]);
    expect(s).toBe("﻿A,B\r\nx,1.5\r\n");
  });
  it("mengutip koma, kutip, dan baris baru", () => {
    expect(selCsv('a,b')).toBe('"a,b"');
    expect(selCsv('kata "kutip"')).toBe('"kata ""kutip"""');
    expect(selCsv("dua\nbaris")).toBe('"dua\nbaris"');
  });
  it("menetralkan rumus di sel teks (CSV injection)", () => {
    for (const r of ["=SUM(A1)", "+1", "-2+3", "@cmd", "\tx"]) expect(selCsv(r).replace(/^"/, "")).toMatch(/^'/);
  });
  it("angka negatif di kolom angka tetap angka; nilai kosong jadi sel kosong", () => {
    expect(selCsv("-5.000", "angka")).toBe("-5");
    expect(selCsv(null, "angka")).toBe("");
    expect(selCsv(undefined)).toBe("");
    expect(selCsv("abc", "angka")).toBe("");
  });
  it("tanggal ditulis ISO", () => {
    expect(selCsv(new Date("2026-12-08T00:00:00Z"), "tanggal")).toBe("2026-12-08");
  });
});
