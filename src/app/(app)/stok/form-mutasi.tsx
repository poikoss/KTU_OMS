import { muat } from "@/lib/halaman";
import { gudangUntuk, pilihanBarang } from "@/lib/services/master";
import { hariIni } from "@/lib/format";
import { aksiMutasi } from "@/app/aksi/stok";
import { FormAksi, Isian, Pilihan, TombolKirim, AreaTeks } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, JudulHalaman, Kartu, Kosong, TombolLink } from "@/components/ui";

export async function FormMutasi({ jenis }: { jenis: "MASUK" | "KELUAR" }) {
  const izin = jenis === "MASUK" ? "stok.masuk.buat" : "stok.keluar.buat";
  const { d } = await muat(izin, async (k) => ({ gudang: await gudangUntuk(k, izin), barang: await pilihanBarang(k) }));
  const masuk = jenis === "MASUK";
  return (
    <>
      <JudulHalaman judul={masuk ? "Catat Barang Masuk" : "Catat Barang Keluar"} kembali={{ href: "/stok", label: "Sisa Stok" }}
        sub={masuk ? "Untuk barang datang di luar PO (mis. pindahan, pengembalian). Barang dari PO dicatat di halaman PO." : "Barang diambil dari gudang. Stok tidak boleh menjadi minus."} />
      {!d.gudang.length ? <Kosong judul="Anda belum ditugaskan di gudang mana pun" teks="Minta Admin menambahkan gudang pada hak akses Anda." /> : (
        <FormAksi jagaPerubahan aksi={aksiMutasi} konfirmasi="Simpan catatan ini? Catatan stok tidak bisa dihapus; kesalahan diperbaiki lewat koreksi yang disetujui.">
          <input type="hidden" name="jenis" value={jenis} />
          <Kartu judul="Keterangan">
            <div className="grid gap-4 sm:grid-cols-2">
              <Pilihan label="Gudang" name="gudangId" wajib opsi={d.gudang.map((g) => ({ nilai: g.id, label: `${g.nama} (${g.site})` }))} kosong={d.gudang.length > 1 ? "— Pilih gudang —" : null} />
              <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} max={hariIni()} />
              <Isian label={masuk ? "Diterima dari" : "Diserahkan kepada"} name="pihak" placeholder={masuk ? "Nama pengirim / asal" : "Nama penerima / unit"} />
              <Isian label="No. dokumen" name="noDokumen" placeholder="Bon, nota, surat jalan" />
            </div>
            <div className="mt-4"><AreaTeks label="Keterangan" name="keterangan" rows={2} /></div>
          </Kartu>
          <Kartu judul="Barang">
            <BarisEditor barang={d.barang} mode="qty" />
          </Kartu>
          <BilahAksi><TombolLink href="/stok" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar><i className="ri-save-3-line" aria-hidden /> Simpan {masuk ? "barang masuk" : "barang keluar"}</TombolKirim></BilahAksi>
        </FormAksi>
      )}
    </>
  );
}
