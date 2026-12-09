import { describe, expect, it } from "vitest";
import { bolehDiGudang, bolehMemutus, cakupanGudang, punya, type PenggunaAkses } from "../../src/lib/izin";

const admin: PenggunaAkses = { id: "a", peran: "ADMIN", grants: [], penugasan: [] };
const mgr: PenggunaAkses = { id: "m", peran: "MANAJEMEN", grants: [], penugasan: [{ jenis: "PO", siteId: null }] };
const gudang: PenggunaAkses = { id: "g", peran: "KARYAWAN", grants: [{ izin: "stok.masuk.buat", siteId: null, gudangId: "G1" }], penugasan: [] };
const lok = [{ gudangId: "G1", siteId: "S1" }, { gudangId: "G2", siteId: "S2" }];

describe("model izin", () => {
  it("Admin = superuser global untuk semua izin, termasuk L4", () => {
    expect(punya(admin, "karyawan.pribadi.lihat")).toBe(true);
    expect(punya(admin, "insentif.nilai.lihat")).toBe(true);
    expect(bolehDiGudang(admin, "stok.masuk.buat", lok[1])).toBe(true);
  });
  it("Manajemen baca-saja secara default", () => {
    expect(punya(mgr, "stok.lihat")).toBe(true);
    expect(punya(mgr, "stok.masuk.buat")).toBe(false);
    expect(punya(mgr, "karyawan.pribadi.lihat")).toBe(false);
    expect(punya(mgr, "akun.kelola")).toBe(false);
  });
  it("Karyawan dibatasi cakupan gudang", () => {
    expect(bolehDiGudang(gudang, "stok.masuk.buat", lok[0])).toBe(true);
    expect(bolehDiGudang(gudang, "stok.masuk.buat", lok[1])).toBe(false);
    expect(cakupanGudang(gudang, "stok.masuk.buat", lok)).toEqual(["G1"]);
    expect(punya(gudang, "po.buat")).toBe(false);
  });
  it("Pembuat tidak pernah boleh memutus dokumennya sendiri, termasuk Admin", () => {
    expect(bolehMemutus(admin, "PO", null, ["a"]).ok).toBe(false);
    expect(bolehMemutus(admin, "PO", null, ["x"]).ok).toBe(true);
    expect(bolehMemutus(mgr, "PO", "S1", ["x"]).ok).toBe(true);
    expect(bolehMemutus(mgr, "RETUR", "S1", ["x"]).ok).toBe(false);
    expect(bolehMemutus(gudang, "PO", null, ["x"]).ok).toBe(false);
  });
});
