import { describe, expect, it } from "vitest";
import {
  akhirEmber, emberTidakGenap, bacaSaringan, hitungPerubahan, kelengkapanData, labelEmber, labelEmberPanjang, panjangHari, periodeBawaan, periodePembanding, satuanUntuk,
} from "../../src/lib/periode-laporan";
import { Salah } from "../../src/lib/galat";

const UUID = "0b9c6f1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b";

describe("Saringan Dashboard Laporan", () => {
  it("bawaan: 6 bulan kalender termasuk bulan berjalan, s.d. hari ini", () => {
    expect(periodeBawaan("2026-12-10")).toEqual({ dari: "2026-07-01", sampai: "2026-12-10" });
    expect(periodeBawaan("2026-03-31")).toEqual({ dari: "2025-10-01", sampai: "2026-03-31" });
    const f = bacaSaringan({}, "2026-12-10");
    expect(f).toMatchObject({ dari: "2026-07-01", sampai: "2026-12-10", banding: "sebelumnya", site: null, gudang: null, kategori: null, satuan: "month" });
  });
  it("menolak tanggal tidak sah, urutan terbalik, periode > 366 hari, id & pembanding tidak sah", () => {
    expect(() => bacaSaringan({ dari: "2026-02-30" }, "2026-12-10")).toThrow(Salah);
    expect(() => bacaSaringan({ dari: "2026-12-11", sampai: "2026-12-10" }, "2026-12-10")).toThrow(Salah);
    expect(() => bacaSaringan({ dari: "2025-01-01", sampai: "2026-12-10" }, "2026-12-10")).toThrow(/366/);
    expect(() => bacaSaringan({ site: "bukan-uuid" }, "2026-12-10")).toThrow(Salah);
    expect(() => bacaSaringan({ banding: "acak" }, "2026-12-10")).toThrow(Salah);
    expect(bacaSaringan({ site: UUID, gudang: UUID, kategori: UUID, banding: "tidak" }, "2026-12-10")).toMatchObject({ site: UUID, gudang: UUID, kategori: UUID, banding: "tidak" });
  });
  it("isian kosong dari formulir GET (site=&banding=) = pilihan bawaan", () => {
    expect(bacaSaringan({ dari: "", sampai: "", site: "", gudang: "", kategori: "", banding: "" }, "2026-12-10"))
      .toMatchObject({ dari: "2026-07-01", sampai: "2026-12-10", site: null, gudang: null, kategori: null, banding: "sebelumnya" });
  });
  it("lebar ember mengikuti panjang periode", () => {
    expect(satuanUntuk({ dari: "2026-12-01", sampai: "2026-12-31" })).toBe("day");
    expect(satuanUntuk({ dari: "2026-09-01", sampai: "2026-12-10" })).toBe("week");
    expect(satuanUntuk({ dari: "2026-06-01", sampai: "2026-12-10" })).toBe("month");
  });
});

describe("Periode pembanding", () => {
  it("sebelumnya: sepanjang periode terpilih, tepat sebelum tanggal awal, tanpa tumpang tindih", () => {
    const p = periodePembanding({ dari: "2026-07-01", sampai: "2026-12-10", banding: "sebelumnya" })!;
    expect(p.sampai).toBe("2026-06-30");
    expect(panjangHari(p)).toBe(panjangHari({ dari: "2026-07-01", sampai: "2026-12-10" }));
  });
  it("tahun lalu: tanggal yang sama; 29 Feb menjadi 28 Feb", () => {
    expect(periodePembanding({ dari: "2026-07-01", sampai: "2026-12-10", banding: "tahun-lalu" })).toEqual({ dari: "2025-07-01", sampai: "2025-12-10" });
    expect(periodePembanding({ dari: "2028-02-01", sampai: "2028-02-29", banding: "tahun-lalu" })).toEqual({ dari: "2027-02-01", sampai: "2027-02-28" });
  });
  it("tanpa pembanding → null", () => {
    expect(periodePembanding({ dari: "2026-07-01", sampai: "2026-12-10", banding: "tidak" })).toBeNull();
  });
});

describe("Perubahan & kelengkapan data", () => {
  it("persen dihitung terhadap pembanding; pembanding 0 tidak menghasilkan persen tak terhingga", () => {
    expect(hitungPerubahan(150, 100)).toEqual({ jenis: "berubah", selisih: 50, persen: 50 });
    expect(hitungPerubahan(75, 100)).toEqual({ jenis: "berubah", selisih: -25, persen: -25 });
    expect(hitungPerubahan(5, 0)).toEqual({ jenis: "baru", selisih: 5 });
    expect(hitungPerubahan(0, 0)).toEqual({ jenis: "sama" });
  });
  it("data tidak tersedia (null) tidak dianggap nol", () => {
    expect(hitungPerubahan(10, null)).toEqual({ jenis: "tidak-ada" });
    expect(hitungPerubahan(null, 10)).toEqual({ jenis: "tidak-ada" });
  });
  it("periode sebelum catatan pertama = tidak tersedia; sebagian = ditandai", () => {
    expect(kelengkapanData("2026-06-11", { dari: "2026-01-01", sampai: "2026-05-31" })).toBe("tidak");
    expect(kelengkapanData("2026-06-11", { dari: "2026-01-01", sampai: "2026-06-30" })).toBe("sebagian");
    expect(kelengkapanData("2026-06-11", { dari: "2026-07-01", sampai: "2026-07-31" })).toBe("penuh");
    expect(kelengkapanData(null, { dari: "2026-07-01", sampai: "2026-07-31" })).toBe("tidak");
  });
});

describe("Label ember", () => {
  it("bulanan pendek & panjang; ember dipotong ke batas periode", () => {
    expect(labelEmber("2026-07-01", "month")).toBe("Jul 26");
    expect(labelEmberPanjang("2026-07-01", "month", { dari: "2026-07-01", sampai: "2026-12-10" })).toBe("Jul 2026");
    expect(labelEmberPanjang("2026-12-01", "month", { dari: "2026-07-01", sampai: "2026-12-10" })).toBe("1 Des 2026 – 10 Des 2026");
    expect(labelEmberPanjang("2026-11-30", "week", { dari: "2026-12-01", sampai: "2026-12-10" })).toBe("1 Des 2026 – 6 Des 2026");
    expect(labelEmber("2026-12-07", "day")).toBe("7 Des");
  });
});

describe("Ember tidak genap", () => {
  const r = { dari: "2026-07-01", sampai: "2026-12-10" };
  it("bulan berjalan & minggu yang terpotong batas periode ditandai", () => {
    expect(akhirEmber("2026-12-01", "month")).toBe("2026-12-31");
    expect(emberTidakGenap("2026-12-01", "month", r)).toBe(true);
    expect(emberTidakGenap("2026-11-01", "month", r)).toBe(false);
    expect(emberTidakGenap("2026-06-29", "week", r)).toBe(true);   // minggu dimulai sebelum periode
    expect(emberTidakGenap("2026-12-07", "week", r)).toBe(true);   // minggu belum selesai
    expect(emberTidakGenap("2026-12-10", "day", r)).toBe(false);
  });
});
