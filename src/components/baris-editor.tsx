"use client";
import { useMemo, useState } from "react";
import { hitungBaris } from "@/lib/hitung";
import { rupiah } from "@/lib/format";
import { cx, kelasTombol } from "./ui";
import { GAYA_PANAH, kelasIsian, kelasPilihan } from "./form";

export interface OpsiBarang { id: string; kode: string; nama: string; satuan: string; part_number?: string | null }

type Mode = "qty" | "selisih" | "permintaan" | "harga";
interface Baris {
  kunci: number; barangId: string; luar: boolean; deskripsi: string; partNumber: string; satuan: string;
  qty: string; harga: string; diskonBentuk: "" | "PERSEN" | "NOMINAL"; diskonNilai: string; keterangan: string;
}

let n = 0;
const baru = (): Baris => ({ kunci: ++n, barangId: "", luar: false, deskripsi: "", partNumber: "", satuan: "", qty: "", harga: "", diskonBentuk: "", diskonNilai: "", keterangan: "" });

/**
 * Editor daftar barang untuk formulir (barang masuk/keluar, PR, PO, penawaran, koreksi).
 * Nilainya dikirim sebagai JSON di input tersembunyi "baris" dan diperiksa ulang di server.
 * Subtotal di layar hanya bantuan; nilai resmi dihitung server.
 */
export function BarisEditor({ barang, mode, boleLuarMaster = false, awal }: { barang: OpsiBarang[]; mode: Mode; boleLuarMaster?: boolean; awal?: Partial<Baris>[] }) {
  const [rows, setRows] = useState<Baris[]>(() => (awal?.length ? awal.map((a) => ({ ...baru(), ...a })) : [baru()]));
  const [cari, setCari] = useState("");
  const peta = useMemo(() => new Map(barang.map((b) => [b.id, b])), [barang]);
  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? barang.filter((b) => `${b.kode} ${b.nama} ${b.part_number ?? ""}`.toLowerCase().includes(q)) : barang;
  }, [barang, cari]);
  const ubah = (k: number, p: Partial<Baris>) => setRows((r) => r.map((x) => (x.kunci === k ? { ...x, ...p } : x)));
  const harga = mode === "harga";

  const json = JSON.stringify(rows.filter((r) => r.barangId || r.deskripsi).map((r) => ({
    barangId: r.luar ? null : r.barangId || null,
    deskripsi: r.luar ? r.deskripsi : peta.get(r.barangId)?.nama ?? "",
    partNumber: r.luar ? r.partNumber : peta.get(r.barangId)?.part_number ?? "",
    satuan: r.luar ? r.satuan : peta.get(r.barangId)?.satuan ?? "",
    qty: r.qty === "" ? null : Number(r.qty),
    ...(harga ? { harga: r.harga === "" ? null : Number(r.harga), diskonBentuk: r.diskonBentuk || null, diskonNilai: Number(r.diskonNilai || 0) } : {}),
    keterangan: r.keterangan || null,
  })));

  // Subtotal perkiraan per baris (dihitung sekali per render, tanpa mutasi di dalam map).
  const subtotal = new Map<number, number | null>(rows.map((r) => {
    if (!harga || r.qty === "" || r.harga === "") return [r.kunci, null];
    try { return [r.kunci, hitungBaris({ qty: Number(r.qty), harga: Number(r.harga), diskonBentuk: r.diskonBentuk || null, diskonNilai: Number(r.diskonNilai || 0) }).subtotal]; } catch { return [r.kunci, null]; }
  }));
  const total = [...subtotal.values()].reduce<number>((a, b) => a + (b ?? 0), 0);
  return (
    <div className="space-y-3">
      <input type="hidden" name="baris" value={json} />
      {barang.length > 12 && (
        <div className="relative">
          <i className="ri-search-line pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
          <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari barang: nama, kode, atau part number"
            className={cx(kelasIsian, "pl-10")} aria-label="Cari barang" />
        </div>
      )}
      <ol className="space-y-3">
        {rows.map((r, i) => {
          const b = peta.get(r.barangId);
          const sub = subtotal.get(r.kunci) ?? null;
          return (
            <li key={r.kunci} className="animate-masuk rounded-2xl border border-gray-200 bg-white p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Barang {i + 1}</span>
                {rows.length > 1 && (
                  <button type="button" onClick={() => setRows((x) => x.filter((y) => y.kunci !== r.kunci))}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-ktu-red" aria-label={`Hapus barang ${i + 1}`}>
                    <i className="ri-delete-bin-line" aria-hidden />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                {!r.luar ? (
                  <div className="sm:col-span-7">
                    <select aria-label={`Pilih barang ${i + 1}`} value={r.barangId} onChange={(e) => ubah(r.kunci, { barangId: e.target.value })} className={kelasPilihan} style={GAYA_PANAH} required={!r.luar}>
                      <option value="">— Pilih barang —</option>
                      {(b && !tersaring.includes(b) ? [b, ...tersaring] : tersaring).map((o) => (
                        <option key={o.id} value={o.id}>{o.nama} · {o.kode}{o.part_number ? ` · ${o.part_number}` : ""}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <input aria-label="Nama barang" placeholder="Nama barang / jasa" value={r.deskripsi} onChange={(e) => ubah(r.kunci, { deskripsi: e.target.value })} className={cx(kelasIsian, "sm:col-span-4")} required />
                    <input aria-label="Part number" placeholder="Part number (boleh kosong)" value={r.partNumber} onChange={(e) => ubah(r.kunci, { partNumber: e.target.value })} className={cx(kelasIsian, "sm:col-span-3")} />
                  </>
                )}
                <div className="flex items-center gap-2 sm:col-span-5">
                  <input aria-label={mode === "selisih" ? "Selisih" : "Jumlah"} inputMode="decimal" type="number" step="any" placeholder={mode === "selisih" ? "Selisih (+/−)" : "Jumlah"}
                    value={r.qty} onChange={(e) => ubah(r.kunci, { qty: e.target.value })} className={cx(kelasIsian, "angka")} required />
                  {r.luar ? (
                    <input aria-label="Satuan" placeholder="Satuan" value={r.satuan} onChange={(e) => ubah(r.kunci, { satuan: e.target.value })} className={cx(kelasIsian, "w-28")} required />
                  ) : <span className="w-14 shrink-0 text-sm text-gray-500">{b?.satuan ?? ""}</span>}
                </div>
                {harga && (
                  <>
                    <label className="sm:col-span-4"><span className="mb-1 block text-xs text-gray-500">Harga satuan (Rp)</span>
                      <input inputMode="decimal" type="number" step="any" min="0" value={r.harga} onChange={(e) => ubah(r.kunci, { harga: e.target.value })} className={cx(kelasIsian, "angka")} required /></label>
                    <label className="sm:col-span-3"><span className="mb-1 block text-xs text-gray-500">Diskon</span>
                      <select value={r.diskonBentuk} onChange={(e) => ubah(r.kunci, { diskonBentuk: e.target.value as Baris["diskonBentuk"] })} className={kelasPilihan} style={GAYA_PANAH}>
                        <option value="">Tanpa diskon</option><option value="PERSEN">Persen (%)</option><option value="NOMINAL">Nominal (Rp)</option>
                      </select></label>
                    <label className="sm:col-span-2"><span className="mb-1 block text-xs text-gray-500">Nilai diskon</span>
                      <input inputMode="decimal" type="number" step="any" min="0" disabled={!r.diskonBentuk} value={r.diskonNilai} onChange={(e) => ubah(r.kunci, { diskonNilai: e.target.value })} className={cx(kelasIsian, "angka")} /></label>
                    <div className="flex flex-col justify-end sm:col-span-3"><span className="text-xs text-gray-500">Subtotal (perkiraan)</span><span className="angka text-base font-semibold">{sub === null ? "—" : rupiah(sub)}</span></div>
                  </>
                )}
                {(mode === "permintaan" || mode === "selisih") && (
                  <input aria-label="Keterangan" placeholder="Keterangan (boleh kosong)" value={r.keterangan} onChange={(e) => ubah(r.kunci, { keterangan: e.target.value })} className={cx(kelasIsian, "sm:col-span-12")} />
                )}
              </div>
              {boleLuarMaster && (
                <label className="mt-2 inline-flex min-h-9 items-center gap-2 text-sm text-gray-600">
                  <input type="checkbox" checked={r.luar} onChange={(e) => ubah(r.kunci, { luar: e.target.checked, barangId: "" })} className="h-4 w-4 accent-primary" />
                  Barang/jasa belum ada di daftar barang
                </label>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setRows((x) => [...x, baru()])} className={kelasTombol("halus")}>
          <i className="ri-add-line" aria-hidden /> Tambah barang
        </button>
        {harga && <p className="text-sm text-gray-600">Jumlah baris: <span className="angka font-semibold text-primary">{rupiah(total)}</span></p>}
      </div>
      {mode === "selisih" && <p className="text-xs text-gray-500">Isi angka positif bila hasil hitung lebih banyak dari catatan, negatif bila lebih sedikit.</p>}
    </div>
  );
}
