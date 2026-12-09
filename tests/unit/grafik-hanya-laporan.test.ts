// Aturan produk: grafik HANYA di Dashboard Laporan. Uji ini gagal bila komponen grafik dipakai di halaman lain
// atau bila halaman lain menggambar grafik sendiri (SVG data, batang ber-tinggi/lebar persen).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(__dirname, "../../src");
const IZIN_GRAFIK = new Set([path.join(SRC, "app/(app)/laporan/page.tsx"), path.join(SRC, "components/grafik.tsx")]);
const LOGO = path.join(SRC, "components/merek.tsx"); // logo merek (SVG dekoratif), bukan grafik data

function semuaBerkas(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? semuaBerkas(p) : /\.(tsx|ts)$/.test(n) ? [p] : [];
  });
}

describe("Grafik hanya di Dashboard Laporan", () => {
  const berkas = semuaBerkas(SRC);
  it("komponen grafik hanya diimpor oleh halaman /laporan", () => {
    const pengimpor = berkas.filter((f) => /from ["']@\/components\/grafik["']|from ["'][./]+components\/grafik["']/.test(readFileSync(f, "utf8")));
    expect(pengimpor.map((f) => path.relative(SRC, f))).toEqual(["app/(app)/laporan/page.tsx"]);
  });
  it("tidak ada halaman/komponen lain yang menggambar grafik sendiri", () => {
    const pola = [/<polyline\b/, /<(rect|path)\b[^>]*\b(height|d)=\{[^}]*(nilai|value|puncak|maks)/, /style=\{\{\s*height:\s*`\$\{[^}]*\}%`/, /style=\{\{\s*width:\s*`\$\{[^`]*\*\s*100\}%`/];
    const melanggar = berkas.filter((f) => !IZIN_GRAFIK.has(f) && f !== LOGO).filter((f) => pola.some((p) => p.test(readFileSync(f, "utf8"))));
    expect(melanggar.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
