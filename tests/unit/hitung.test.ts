import { describe, expect, it } from "vitest";
import { hitungBaris, hitungTotal, posisiBaris, totalBeda } from "../../src/lib/hitung";

describe("hitung nilai baris & dokumen", () => {
  it("diskon persen: qty × harga × (1 − d)", () => {
    expect(hitungBaris({ qty: 3, harga: 150_000, diskonBentuk: "PERSEN", diskonNilai: 10 })).toEqual({ bruto: 450_000, diskonRupiah: 45_000, subtotal: 405_000 });
  });
  it("diskon nominal", () => {
    expect(hitungBaris({ qty: 2, harga: 99_999.99, diskonBentuk: "NOMINAL", diskonNilai: 0.98 }).subtotal).toBe(199_999);
  });
  it("menolak diskon lebih besar dari nilai baris dan persen di luar 0–100", () => {
    expect(() => hitungBaris({ qty: 1, harga: 10, diskonBentuk: "NOMINAL", diskonNilai: 11 })).toThrow();
    expect(() => hitungBaris({ qty: 1, harga: 10, diskonBentuk: "PERSEN", diskonNilai: 101 })).toThrow();
  });
  it("total = Σ subtotal − diskon dokumen + PPN (sesuai dokumen) + biaya", () => {
    expect(hitungTotal([405_000, 199_999], 4_999, 66_000, 25_000)).toBe(691_000);
    expect(totalBeda(691_000, 691_000.5)).toBe(false);
    expect(totalBeda(691_000, 700_000)).toBe(true);
  });
});

describe("posisi kuantitas baris PO (contoh arsitektur §6.3.6)", () => {
  it("dipesan 10 → datang 9, baik 8, ditolak 1, dikembalikan 1, ditagih 7, sisa 0–3", () => {
    const p = posisiBaris({
      dipesan: 10,
      penerimaan: [{ sjVendor: 6, datang: 5, baik: 4, ditolak: 1 }, { sjVendor: null, datang: 4, baik: 4, ditolak: 0 }],
      dikembalikan: 1,
      faktur: [4, 4],
      nota: [{ jenis: "KREDIT", qty: 1 }],
    });
    expect(p).toMatchObject({ dipesan: 10, datang: 9, baik: 8, ditolak: 1, dikembalikan: 1, ditagih: 7, sisaMin: 0, sisaMax: 3 });
  });
});
