import { crc32, inflateRawSync } from "node:zlib";

/*
 * Pembaca & penulis ZIP minimal untuk berkas XLSX. Sengaja tanpa pustaka pihak ketiga dan dengan batas ketat:
 * - hanya metode simpan (0) dan deflate (8); berkas terenkripsi, ZIP64, dan multi-disk ditolak;
 * - jumlah entri, ukuran per entri, dan total hasil ekstrak dibatasi (melindungi dari "zip bomb");
 * - isi tidak pernah ditulis ke disk dan tidak ada yang dijalankan.
 */
export class ZipRusak extends Error {}

const MAKS_ENTRI = 300;
const MAKS_ENTRI_BYTE = 40 * 1024 * 1024;
const MAKS_TOTAL_BYTE = 80 * 1024 * 1024;

export interface EntriZip { nama: string; metode: number; crc: number; ukuranTerkompres: number; ukuranAsli: number; offsetLokal: number }

export function bacaDaftarZip(buf: Buffer): Map<string, EntriZip> {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw new ZipRusak("Bukan berkas ZIP/XLSX.");
  // End of central directory: cari dari belakang (komentar maks 64 KB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipRusak("Struktur ZIP tidak lengkap.");
  const jumlah = buf.readUInt16LE(eocd + 10), ukuranCd = buf.readUInt32LE(eocd + 12), offsetCd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt16LE(eocd + 4) !== 0 || buf.readUInt16LE(eocd + 6) !== 0) throw new ZipRusak("ZIP multi-bagian tidak didukung.");
  if (jumlah === 0xffff || offsetCd === 0xffffffff) throw new ZipRusak("ZIP64 tidak didukung.");
  if (jumlah > MAKS_ENTRI) throw new ZipRusak("Isi berkas terlalu banyak.");
  if (offsetCd + ukuranCd > eocd) throw new ZipRusak("Struktur ZIP rusak.");
  const hasil = new Map<string, EntriZip>();
  let p = offsetCd;
  for (let n = 0; n < jumlah; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipRusak("Daftar isi ZIP rusak.");
    const flag = buf.readUInt16LE(p + 8), metode = buf.readUInt16LE(p + 10);
    const ukuranTerkompres = buf.readUInt32LE(p + 20), ukuranAsli = buf.readUInt32LE(p + 24);
    const pjNama = buf.readUInt16LE(p + 28), pjExtra = buf.readUInt16LE(p + 30), pjKomentar = buf.readUInt16LE(p + 32);
    const offsetLokal = buf.readUInt32LE(p + 42);
    const nama = buf.subarray(p + 46, p + 46 + pjNama).toString("utf8");
    if (flag & 0x1) throw new ZipRusak("Berkas terenkripsi/berpassword tidak didukung.");
    if (hasil.has(nama)) throw new ZipRusak("Nama isi ZIP ganda.");
    hasil.set(nama, { nama, metode, crc: buf.readUInt32LE(p + 16), ukuranTerkompres, ukuranAsli, offsetLokal });
    p += 46 + pjNama + pjExtra + pjKomentar;
  }
  return hasil;
}

export function bacaEntri(buf: Buffer, e: EntriZip, terpakai: { byte: number }): Buffer {
  const p = e.offsetLokal;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) throw new ZipRusak("Isi ZIP rusak.");
  const mulai = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  if (mulai + e.ukuranTerkompres > buf.length) throw new ZipRusak("Isi ZIP terpotong.");
  if (e.ukuranAsli > MAKS_ENTRI_BYTE || terpakai.byte + e.ukuranAsli > MAKS_TOTAL_BYTE) throw new ZipRusak("Isi berkas terlalu besar setelah diekstrak.");
  const data = buf.subarray(mulai, mulai + e.ukuranTerkompres);
  let isi: Buffer;
  if (e.metode === 0) isi = Buffer.from(data);
  else if (e.metode === 8) {
    try { isi = inflateRawSync(data, { maxOutputLength: Math.min(MAKS_ENTRI_BYTE, MAKS_TOTAL_BYTE - terpakai.byte) }); }
    catch { throw new ZipRusak("Isi berkas terlalu besar atau rusak."); }
  } else throw new ZipRusak("Metode kompresi tidak didukung.");
  if (isi.length !== e.ukuranAsli || (crc32(isi) >>> 0) !== e.crc) throw new ZipRusak("Isi berkas rusak (checksum tidak cocok).");
  terpakai.byte += isi.length;
  return isi;
}

/** Menulis ZIP sederhana (metode simpan). Dipakai untuk templat XLSX. */
export function tulisZip(berkas: { nama: string; isi: Buffer }[]): Buffer {
  const lokal: Buffer[] = [], pusat: Buffer[] = [];
  let offset = 0;
  for (const b of berkas) {
    const nama = Buffer.from(b.nama, "utf8"), crc = crc32(b.isi) >>> 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(b.isi.length, 18); h.writeUInt32LE(b.isi.length, 22);
    h.writeUInt16LE(nama.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(b.isi.length, 20); c.writeUInt32LE(b.isi.length, 24);
    c.writeUInt16LE(nama.length, 28); c.writeUInt32LE(offset, 42);
    lokal.push(h, nama, b.isi); pusat.push(c, nama);
    offset += h.length + nama.length + b.isi.length;
  }
  const cd = Buffer.concat(pusat), akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0); akhir.writeUInt16LE(berkas.length, 8); akhir.writeUInt16LE(berkas.length, 10);
  akhir.writeUInt32LE(cd.length, 12); akhir.writeUInt32LE(offset, 16);
  return Buffer.concat([...lokal, cd, akhir]);
}
