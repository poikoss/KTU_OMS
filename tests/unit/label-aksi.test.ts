import { describe, expect, it } from "vitest";
import { labelAksi } from "../../src/lib/label-aksi";

describe("labelAksi", () => {
  it("kode yang dikenal → kalimat", () => {
    expect(labelAksi("stok.keluar")).toBe("Mencatat barang keluar");
    expect(labelAksi("akses.halaman")).toBe("Membuka halaman tanpa izin");
  });
  it("keputusan & ekspor dinamis", () => {
    expect(labelAksi("pr.setujui")).toBe("Menyetujui · Permintaan barang");
    expect(labelAksi("koreksi_stok.tolak")).toBe("Menolak · Koreksi stok (penyesuaian/pembalikan)");
    expect(labelAksi("ekspor.posisi-stok")).toBe("Mengekspor laporan posisi stok");
  });
  it("kode tak dikenal tidak ditebak, hanya dirapikan", () => {
    expect(labelAksi("contoh.hal_baru")).toBe("Contoh · hal baru");
    expect(labelAksi("tunggal")).toBe("Tunggal");
  });
});
