// Uji pembaca XLSX/CSV, penolakan berkas berbahaya, dan validasi isi baris impor (tanpa database).
import { deflateRawSync, crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BerkasTolak, bacaCsv, bacaXlsx, kenaliFormat, tulisXlsx } from "../../src/lib/impor/berkas";
import { tulisZip } from "../../src/lib/impor/zip";
import { periksaIsi, petakanJudul, type JenisImpor } from "../../src/lib/impor/jenis";
import { templat } from "../../src/lib/impor/templat";

const teks = (rows: BarisUji[]) => rows.map((r) => r.sel.map((s) => s.nilai));
type BarisUji = { nomor: number; sel: { nilai: string; rumus?: boolean; galat?: boolean }[] };

/** ZIP dengan entri deflate (seperti keluaran Excel). */
function zipDeflate(berkas: { nama: string; isi: Buffer; ukuranPalsu?: number }[]): Buffer {
  const lokal: Buffer[] = [], pusat: Buffer[] = [];
  let off = 0;
  for (const b of berkas) {
    const nama = Buffer.from(b.nama), data = deflateRawSync(b.isi), crc = crc32(b.isi) >>> 0, asli = b.ukuranPalsu ?? b.isi.length;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(asli, 22); h.writeUInt16LE(nama.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(asli, 24); c.writeUInt16LE(nama.length, 28); c.writeUInt32LE(off, 42);
    lokal.push(h, nama, data); pusat.push(c, nama); off += 30 + nama.length + data.length;
  }
  const cd = Buffer.concat(pusat), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(berkas.length, 8); e.writeUInt16LE(berkas.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...lokal, cd, e]);
}
const b = (s: string) => Buffer.from(s, "utf8");
/** Workbook bergaya Excel: shared strings, rich text, prefiks namespace, rumus, galat, angka, sel kosong yang dilewati. */
function workbookExcel(extra: { nama: string; isi: Buffer }[] = [], sheetXml?: string) {
  return zipDeflate([
    { nama: "[Content_Types].xml", isi: b("<Types/>") },
    { nama: "xl/workbook.xml", isi: b(`<?xml version="1.0"?><x:workbook xmlns:x="m" xmlns:r="r"><x:sheets><x:sheet name="Petunjuk" sheetId="1" r:id="rId2"/><x:sheet name="Data" sheetId="2" r:id="rId1"/></x:sheets></x:workbook>`) },
    { nama: "xl/_rels/workbook.xml.rels", isi: b(`<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`) },
    { nama: "xl/sharedStrings.xml", isi: b(`<sst><si><t>kode</t></si><si><t>nama</t></si><si><r><t>Kotak </t></r><r><t xml:space="preserve">kecil &amp; besar</t></r><rPh><t>X</t></rPh></si><si><t>DUS</t></si></sst>`) },
    { nama: "xl/worksheets/sheet1.xml", isi: b(sheetXml ?? `<x:worksheet xmlns:x="m"><x:sheetData>
      <x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c></x:row>
      <x:row r="2"><x:c r="A2" t="s"><x:v>3</x:v></x:c><x:c r="B2" t="s"><x:v>2</x:v></x:c></x:row>
      <x:row r="4"><x:c r="A4"><x:v>123</x:v></x:c><x:c r="C4" t="e"><x:v>#N/A</x:v></x:c></x:row>
      <x:row r="5"><x:c r="A5" t="str"><x:f>"=1+1"</x:f><x:v>2</x:v></x:c><x:c r="B5" s="1"/></x:row>
    </x:sheetData></x:worksheet>`) },
    { nama: "xl/worksheets/sheet2.xml", isi: b(`<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>bukan data</t></is></c></row></sheetData></worksheet>`) },
    ...extra,
  ]);
}

describe("Format berkas", () => {
  it("mengenali format dari isi, bukan hanya nama", () => {
    expect(kenaliFormat("a.xlsx", templat("satuan", "xlsx").isi)).toBe("XLSX");
    expect(kenaliFormat("a.CSV", b("kode,nama\n"))).toBe("CSV");
    expect(() => kenaliFormat("a.xlsx", b("kode,nama"))).toThrow(/bukan .xlsx/);
    expect(() => kenaliFormat("a.csv", templat("satuan", "xlsx").isi)).toThrow(/bukan CSV/);
    expect(() => kenaliFormat("a.xls", b("x"))).toThrow(/\.xls tidak diterima/);
    expect(() => kenaliFormat("a.xlsm", b("x"))).toThrow(/tanpa makro/);
    expect(() => kenaliFormat("virus.exe", b("MZ"))).toThrow(/Hanya berkas/);
    expect(() => kenaliFormat("a.xlsx", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]))).toThrow(/Excel lama atau terenkripsi/);
    expect(() => kenaliFormat("a.csv", Buffer.alloc(0))).toThrow(/kosong/);
    expect(() => kenaliFormat("a.csv", Buffer.alloc(5 * 1024 * 1024 + 1, 97))).toThrow(/5 MB/);
  });
});

describe("XLSX", () => {
  it("templat buatan sendiri terbaca ulang persis (sheet Data, judul sesuai definisi)", () => {
    for (const j of ["satuan", "kategori", "site", "gudang", "barang", "vendor"] as JenisImpor[]) {
      const l = bacaXlsx(templat(j, "xlsx").isi);
      expect(l.lembar).toBe("Data");
      expect(petakanJudul(j, l.baris[0].sel).galat).toEqual([]);
    }
  });
  it("tulis → baca: karakter khusus, kode berawalan nol, dan unicode tidak berubah", () => {
    const isi = tulisXlsx([{ nama: "Data", baris: [["kode", "nama"], ["007", "A & B <c> \"d\" é 🚚"]] }]);
    expect(teks(bacaXlsx(isi).baris)).toEqual([["kode", "nama"], ["007", "A & B <c> \"d\" é 🚚"]]);
  });
  it("membaca gaya Excel: deflate, shared string, rich text, namespace, sheet 'Data' walau bukan yang pertama; rumus & galat ditandai", () => {
    const l = bacaXlsx(workbookExcel());
    expect(l.lembar).toBe("Data");
    expect(l.baris.map((r) => r.nomor)).toEqual([1, 2, 4, 5]);
    expect(l.baris[1].sel.map((s) => s.nilai)).toEqual(["DUS", "Kotak kecil & besar"]);
    expect(l.baris[2].sel[0].nilai).toBe("123");
    expect(l.baris[2].sel[1].nilai).toBe("");
    expect(l.baris[2].sel[2].galat).toBe(true);
    expect(l.baris[3].sel[0]).toMatchObject({ nilai: "2", rumus: true });
  });
  it("menolak makro, DTD/ENTITY, zip bomb, dan ZIP rusak", () => {
    expect(() => bacaXlsx(workbookExcel([{ nama: "xl/vbaProject.bin", isi: b("x") }]))).toThrow(/makro/);
    expect(() => bacaXlsx(workbookExcel([], `<!DOCTYPE x [<!ENTITY a "aaaa">]><worksheet/>`))).toThrow(/deklarasi XML/);
    const bom = zipDeflate([{ nama: "xl/workbook.xml", isi: Buffer.alloc(41 * 1024 * 1024, 32) }]);
    expect(bom.length).toBeLessThan(200 * 1024);
    expect(() => bacaXlsx(bom)).toThrow(BerkasTolak);
    const bohong = zipDeflate([{ nama: "xl/workbook.xml", isi: Buffer.alloc(2 * 1024 * 1024, 32), ukuranPalsu: 10 }]);
    expect(() => bacaXlsx(bohong)).toThrow(/terlalu besar atau rusak|checksum/);
    const rusak = templat("satuan", "xlsx").isi.subarray(0, 300);
    expect(() => bacaXlsx(rusak)).toThrow(BerkasTolak);
    expect(() => bacaXlsx(tulisZip([{ nama: "a.txt", isi: b("x") }]))).toThrow(/workbook Excel/);
  });
});

describe("CSV", () => {
  it("BOM, koma, kutip, baris baru di dalam kutip, CRLF", () => {
    const l = bacaCsv(b('﻿kode,nama\r\nA1,"Satu, dua"\r\nB2,"Baris ""satu""\nbaris dua"\r\n'));
    expect(teks(l.baris)).toEqual([["kode", "nama"], ["A1", "Satu, dua"], ["B2", 'Baris "satu"\nbaris dua']]);
  });
  it("titik koma (Excel Indonesia) dikenali otomatis", () => {
    expect(teks(bacaCsv(b("kode;nama\nA;Satu, koma\n")).baris)).toEqual([["kode", "nama"], ["A", "Satu, koma"]]);
  });
  it("menolak encoding bukan UTF-8 dan kutip yang tidak ditutup", () => {
    expect(() => bacaCsv(Buffer.from([0x6b, 0x6f, 0x64, 0x65, 0x0a, 0xe9, 0x0a]))).toThrow(/UTF-8/);
    expect(() => bacaCsv(b('kode,nama\nA,"tanpa tutup\n'))).toThrow(/tidak ditutup/);
  });
});

describe("Judul kolom", () => {
  it("huruf besar/spasi/tanda * diabaikan; kolom wajib hilang, tak dikenal, dan ganda ditolak", () => {
    const sel = (xs: string[]) => xs.map((nilai) => ({ nilai }));
    expect(petakanJudul("gudang", sel(["Kode Site*", " KODE ", "Nama"])).galat).toEqual([]);
    expect(petakanJudul("gudang", sel(["kode", "nama"])).galat.join(" ")).toMatch(/wajib tidak ada: kode_site/);
    expect(petakanJudul("satuan", sel(["kode", "nama", "harga"])).galat.join(" ")).toMatch(/"harga" tidak dikenal/);
    expect(petakanJudul("satuan", sel(["kode", "nama", "Nama"])).galat.join(" ")).toMatch(/lebih dari sekali/);
    expect(petakanJudul("satuan", sel(["", ""])).galat.join(" ")).toMatch(/kosong/);
  });
});

describe("Isi baris", () => {
  const cek = (jenis: JenisImpor, judul: string[], isi: (string | { nilai: string; rumus?: boolean })[]) => {
    const { indeks } = petakanJudul(jenis, judul.map((nilai) => ({ nilai })));
    return periksaIsi(jenis, indeks, { nomor: 2, sel: isi.map((x) => (typeof x === "string" ? { nilai: x } : x)) });
  };
  it("merapikan nilai sah: kode jadi kapital, spasi ganda dirapikan, angka jadi number", () => {
    const r = cek("barang", ["nama", "satuan", "batas_min", "batas_max"], ["  Filter   contoh ", "pcs", "1.5", "10"]);
    expect(r.kesalahan).toEqual([]);
    expect(r.data).toMatchObject({ nama: "Filter contoh", satuan: "PCS", batas_min: 1.5, batas_max: 10 });
    expect(r.mentah.nama).toBe("  Filter   contoh ");
  });
  it("menolak rumus, awalan rumus (formula injection), dan karakter kontrol; telepon +62 tetap sah", () => {
    expect(cek("satuan", ["kode", "nama"], ["BOX", { nilai: "2", rumus: true }]).kesalahan.join()).toMatch(/rumus Excel/);
    for (const v of ["=HYPERLINK(\"http://x\")", "@SUM(A1)", "+cmd|' /C calc'!A0", "-2+3+cmd"]) {
      expect(cek("vendor", ["nama"], [v]).kesalahan.join()).toMatch(/karakter rumus/);
    }
    expect(cek("vendor", ["nama"], ["Vendor\u0007"]).kesalahan.join()).toMatch(/karakter kontrol/);
    expect(cek("vendor", ["nama", "telepon"], ["V", "+62 (812) 0000-1111"]).kesalahan).toEqual([]);
  });
  it("wajib, panjang, format kode, email, telepon, angka", () => {
    expect(cek("satuan", ["kode", "nama"], ["", ""]).kesalahan).toEqual(["kode: wajib diisi.", "nama: wajib diisi."]);
    expect(cek("satuan", ["kode", "nama"], ["KODE SPASI", "x".repeat(61)]).kesalahan.join()).toMatch(/tanpa spasi.*maksimal 60/);
    expect(cek("vendor", ["nama", "email", "telepon"], ["V", "bukan-email", "abc"]).kesalahan).toHaveLength(2);
    expect(cek("barang", ["nama", "satuan", "batas_min"], ["B", "PCS", "1,5"]).kesalahan.join()).toMatch(/titik sebagai pemisah desimal/);
    expect(cek("barang", ["nama", "satuan", "batas_min"], ["B", "PCS", "-1"]).kesalahan.join()).toMatch(/0 sampai/);
    expect(cek("barang", ["nama", "satuan", "batas_min"], ["B", "PCS", "dua"]).kesalahan.join()).toMatch(/harus berupa angka/);
    expect(cek("barang", ["nama", "satuan", "batas_min"], ["B", "PCS", "0.0001"]).kesalahan.join()).toMatch(/3 angka/);
    expect(cek("barang", ["nama", "satuan", "batas_min", "batas_rop", "batas_max"], ["B", "PCS", "9", "20", "5"]).kesalahan).toHaveLength(2);
  });
});
