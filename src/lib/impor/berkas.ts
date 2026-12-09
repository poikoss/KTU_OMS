import { ZipRusak, bacaDaftarZip, bacaEntri, tulisZip } from "./zip";

/*
 * Membaca XLSX/CSV menjadi tabel teks. Tidak ada rumus/makro yang dijalankan:
 * - sel berisi rumus ditandai (akan dikarantina), bukan dihitung;
 * - workbook bermakro (vbaProject.bin), DTD/ENTITY XML, berkas terenkripsi, dan .xls lama ditolak.
 */
export class BerkasTolak extends Error {}

// 4 MB: batas badan permintaan fungsi Vercel 4,5 MB (termasuk overhead multipart). Berlaku sama di semua lingkungan.
export const MAKS_UKURAN = 4 * 1024 * 1024;
export const MAKS_BARIS_DATA = 5000;
const MAKS_KOLOM = 50;

export interface Sel { nilai: string; rumus?: boolean; galat?: boolean }
export interface BarisBerkas { nomor: number; sel: Sel[] }
export interface Lembar { lembar: string | null; baris: BarisBerkas[] }
export type FormatBerkas = "XLSX" | "CSV";

/** Menentukan format dari nama + isi (bukan hanya ekstensi). */
export function kenaliFormat(nama: string, isi: Buffer): FormatBerkas {
  const ext = nama.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (isi.length === 0) throw new BerkasTolak("Berkas kosong.");
  if (isi.length > MAKS_UKURAN) throw new BerkasTolak(`Ukuran berkas melebihi ${MAKS_UKURAN / 1024 / 1024} MB.`);
  const zip = isi.length >= 4 && isi.readUInt32LE(0) === 0x04034b50;
  const ole = isi.length >= 8 && isi.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (ext === "xlsx") {
    if (ole) throw new BerkasTolak("Berkas ini format Excel lama atau terenkripsi. Simpan ulang sebagai .xlsx (Excel Workbook) tanpa password.");
    if (!zip) throw new BerkasTolak("Isi berkas bukan .xlsx yang sah walaupun namanya berakhiran .xlsx.");
    return "XLSX";
  }
  if (ext === "csv") {
    if (zip || ole) throw new BerkasTolak("Isi berkas bukan CSV teks. Pilih format .csv atau .xlsx yang sesuai.");
    return "CSV";
  }
  if (ext === "xls" || ext === "xlsm" || ext === "xlsb") throw new BerkasTolak(`Format .${ext} tidak diterima. Simpan sebagai .xlsx (Excel Workbook, tanpa makro) atau .csv.`);
  throw new BerkasTolak("Hanya berkas .xlsx atau .csv yang diterima.");
}

export function bacaBerkas(format: FormatBerkas, isi: Buffer): Lembar {
  return format === "XLSX" ? bacaXlsx(isi) : bacaCsv(isi);
}

// ------------------------------------------------------------------ CSV
export function bacaCsv(isi: Buffer): Lembar {
  let teks: string;
  try { teks = new TextDecoder("utf-8", { fatal: true }).decode(isi); }
  catch { throw new BerkasTolak("CSV harus disimpan dengan encoding UTF-8 (di Excel: \"CSV UTF-8 (Comma delimited)\")."); }
  if (teks.charCodeAt(0) === 0xfeff) teks = teks.slice(1);
  if (teks.includes("\0")) throw new BerkasTolak("Isi CSV mengandung karakter biner. Pastikan berkasnya CSV teks.");
  const pemisah = tebakPemisah(teks);
  const baris: BarisBerkas[] = [];
  let sel: string[] = [], buf = "", kutip = false, i = 0, nomor = 1;
  const tutupBaris = () => {
    sel.push(buf); buf = "";
    baris.push({ nomor, sel: sel.map((nilai) => ({ nilai })) });
    if (baris.length > MAKS_BARIS_DATA + 1) throw new BerkasTolak(`Maksimal ${MAKS_BARIS_DATA.toLocaleString("id-ID")} baris data per berkas. Pecah berkas menjadi beberapa bagian.`);
    if (sel.length > MAKS_KOLOM) throw new BerkasTolak(`Terlalu banyak kolom (maks ${MAKS_KOLOM}).`);
    sel = []; nomor++;
  };
  while (i < teks.length) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') { if (teks[i + 1] === '"') { buf += '"'; i += 2; continue; } kutip = false; i++; continue; }
      buf += c; i++; continue;
    }
    if (c === '"' && buf === "") { kutip = true; i++; continue; }
    if (c === pemisah) { sel.push(buf); buf = ""; i++; continue; }
    if (c === "\r" || c === "\n") { tutupBaris(); i += c === "\r" && teks[i + 1] === "\n" ? 2 : 1; continue; }
    buf += c; i++;
  }
  if (kutip) throw new BerkasTolak("Tanda kutip (\") di CSV tidak ditutup. Periksa isi berkas.");
  if (buf !== "" || sel.length) tutupBaris();
  return { lembar: null, baris };
}

/** Excel berbahasa Indonesia biasanya memakai titik koma; ambil dari baris judul. */
function tebakPemisah(teks: string): "," | ";" {
  const judul = teks.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, "");
  return (judul.match(/;/g)?.length ?? 0) > (judul.match(/,/g)?.length ?? 0) ? ";" : ",";
}

// ------------------------------------------------------------------ XLSX
const NS = "(?:[A-Za-z_][\\w.-]*:)?";
const tagRe = (tag: string, flags = "g") => new RegExp(`<${NS}${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${NS}${tag}>)`, flags);
const attr = (a: string, n: string) => a.match(new RegExp(`(?:^|\\s)${n}\\s*=\\s*"([^"]*)"`))?.[1] ?? a.match(new RegExp(`(?:^|\\s)${n}\\s*=\\s*'([^']*)'`))?.[1];

function urai(x: string): string {
  return x.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === "#") { const n = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""; }
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e];
  }).replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
function teksRun(xml: string): string {
  const tanpaFonetik = xml.replace(new RegExp(`<${NS}rPh\\b[\\s\\S]*?</${NS}rPh>`, "g"), "");
  let s = "";
  for (const m of tanpaFonetik.matchAll(tagRe("t"))) s += urai(m[2] ?? "");
  return s;
}
function kolomKeIndeks(ref: string): number {
  const h = ref.match(/^([A-Z]{1,3})/)?.[1];
  if (!h) return -1;
  let n = 0;
  for (const c of h) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export function bacaXlsx(isi: Buffer): Lembar {
  let daftar;
  try { daftar = bacaDaftarZip(isi); } catch (e) { throw new BerkasTolak(e instanceof ZipRusak ? `Berkas .xlsx tidak bisa dibaca: ${e.message}` : "Berkas .xlsx tidak bisa dibaca."); }
  if ([...daftar.keys()].some((n) => /vbaProject\.bin$/i.test(n))) throw new BerkasTolak("Berkas berisi makro. Simpan sebagai .xlsx biasa (Excel Workbook) tanpa makro.");
  const terpakai = { byte: 0 };
  const xml = (nama: string, wajib = true): string | null => {
    const e = daftar.get(nama);
    if (!e) { if (wajib) throw new BerkasTolak("Berkas bukan workbook Excel (.xlsx) yang sah."); return null; }
    let s: string;
    try { s = bacaEntri(isi, e, terpakai).toString("utf8"); } catch (x) { throw new BerkasTolak(x instanceof ZipRusak ? `Berkas .xlsx tidak bisa dibaca: ${x.message}` : "Berkas .xlsx tidak bisa dibaca."); }
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new BerkasTolak("Berkas .xlsx berisi deklarasi XML yang tidak diizinkan.");
    return s;
  };
  const wb = xml("xl/workbook.xml")!;
  const sheets = [...wb.matchAll(tagRe("sheet"))].map((m) => ({ nama: urai(attr(m[1], "name") ?? ""), rid: m[1].match(/\s[\w]+:id\s*=\s*"([^"]+)"/)?.[1], tersembunyi: /hidden/i.test(attr(m[1], "state") ?? "") }));
  const pilih = sheets.find((s) => s.nama.trim().toLowerCase() === "data") ?? sheets.find((s) => !s.tersembunyi);
  if (!pilih?.rid) throw new BerkasTolak("Workbook tidak berisi sheet data.");
  const rels = xml("xl/_rels/workbook.xml.rels")!;
  const target = [...rels.matchAll(tagRe("Relationship"))].find((m) => attr(m[1], "Id") === pilih.rid)?.[1];
  let jalur = target ? attr(target, "Target") : undefined;
  if (!jalur) throw new BerkasTolak("Sheet data tidak ditemukan di workbook.");
  jalur = jalur.startsWith("/") ? jalur.slice(1) : `xl/${jalur}`;
  jalur = jalur.split("/").reduce<string[]>((a, b) => (b === ".." ? a.slice(0, -1) : b === "." ? a : [...a, b]), []).join("/");

  const ss = xml("xl/sharedStrings.xml", false);
  const bersama = ss ? [...ss.matchAll(tagRe("si"))].map((m) => teksRun(m[2] ?? "")) : [];
  const sheet = xml(jalur)!;
  const baris: BarisBerkas[] = [];
  let nomorSebelum = 0;
  for (const m of sheet.matchAll(tagRe("row"))) {
    const nomor = Number(attr(m[1], "r")) || nomorSebelum + 1;
    nomorSebelum = nomor;
    if (nomor > MAKS_BARIS_DATA + 1) {
      if ((m[2] ?? "").match(/<(?:\w+:)?v>|<(?:\w+:)?t\b/)) throw new BerkasTolak(`Maksimal ${MAKS_BARIS_DATA.toLocaleString("id-ID")} baris data per berkas. Pecah berkas menjadi beberapa bagian.`);
      continue;
    }
    const sel: Sel[] = [];
    let kolomSebelum = -1;
    for (const c of (m[2] ?? "").matchAll(tagRe("c"))) {
      const ref = attr(c[1], "r");
      const k = ref ? kolomKeIndeks(ref) : kolomSebelum + 1;
      kolomSebelum = k;
      if (k < 0) continue;
      if (k >= MAKS_KOLOM) throw new BerkasTolak(`Terlalu banyak kolom (maks ${MAKS_KOLOM}).`);
      const t = attr(c[1], "t") ?? "n", dalam = c[2] ?? "";
      const v = dalam.match(new RegExp(`<${NS}v>([\\s\\S]*?)</${NS}v>`))?.[1];
      let nilai = "";
      if (t === "s") nilai = bersama[Number(v)] ?? "";
      else if (t === "inlineStr") nilai = teksRun(dalam.match(new RegExp(`<${NS}is>([\\s\\S]*?)</${NS}is>`))?.[1] ?? "");
      else if (t === "b") nilai = v === "1" ? "TRUE" : v === "0" ? "FALSE" : "";
      else nilai = v !== undefined ? urai(v) : "";
      while (sel.length < k) sel.push({ nilai: "" });
      sel[k] = { nilai, ...(new RegExp(`<${NS}f\\b`).test(dalam) ? { rumus: true } : {}), ...(t === "e" ? { galat: true } : {}) };
    }
    baris.push({ nomor, sel });
  }
  return { lembar: pilih.nama, baris };
}

// ------------------------------------------------------------------ penulis templat
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ref = (r: number, c: number) => { let s = "", n = c + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return `${s}${r}`; };

/** Workbook XLSX sederhana: semua sel teks (inline), baris pertama tebal. Sel kosong dibiarkan teks agar kode seperti 001 tidak berubah. */
export function tulisXlsx(lembar: { nama: string; baris: string[][]; lebar?: number[]; teksKolom?: number }[]): Buffer {
  const b = (s: string) => Buffer.from(s, "utf8");
  const sheetXml = (l: (typeof lembar)[number]) => {
    const cols = l.lebar?.length ? `<cols>${l.lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${l.teksKolom ? ' style="2"' : ""}/>`).join("")}</cols>` : "";
    const rows = l.baris.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => `<c r="${ref(i + 1, c)}" t="inlineStr"${i === 0 ? ' s="1"' : l.teksKolom ? ' s="2"' : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData></worksheet>`;
  };
  const files = [
    { nama: "[Content_Types].xml", isi: b(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${lembar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`) },
    { nama: "_rels/.rels", isi: b(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nama: "xl/workbook.xml", isi: b(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${lembar.map((l, i) => `<sheet name="${esc(l.nama)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`) },
    { nama: "xl/_rels/workbook.xml.rels", isi: b(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lembar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${lembar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nama: "xl/styles.xml", isi: b(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="0"/><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`) },
    ...lembar.map((l, i) => ({ nama: `xl/worksheets/sheet${i + 1}.xml`, isi: b(sheetXml(l)) })),
  ];
  return tulisZip(files);
}
