/*
 * Penulis CSV (RFC 4180) untuk ekspor laporan.
 * - BOM UTF-8 agar Excel membaca huruf dengan benar; baris diakhiri CRLF.
 * - Sel teks yang diawali = + - @ tab atau CR diberi awalan ' agar tidak dijalankan sebagai rumus
 *   (CSV/formula injection). Kolom angka ditulis apa adanya dengan titik desimal.
 */
export interface KolomCsv { kunci: string; judul: string; jenis?: "teks" | "angka" | "tanggal" | "waktu" }

const RUMUS = /^[=+\-@\t\r]/;

export function selCsv(v: unknown, jenis: KolomCsv["jenis"] = "teks"): string {
  if (v === null || v === undefined || v === "") return "";
  let s: string;
  if (v instanceof Date) s = jenis === "tanggal" ? v.toISOString().slice(0, 10) : v.toISOString();
  else if (jenis === "angka") {
    const n = Number(v);
    s = Number.isFinite(n) ? String(n) : "";
    return s;
  } else s = String(v);
  if (RUMUS.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function keCsv(kolom: KolomCsv[], baris: Record<string, unknown>[]): string {
  const kepala = kolom.map((k) => selCsv(k.judul)).join(",");
  const isi = baris.map((b) => kolom.map((k) => selCsv(b[k.kunci], k.jenis)).join(","));
  return "﻿" + [kepala, ...isi].join("\r\n") + "\r\n";
}
