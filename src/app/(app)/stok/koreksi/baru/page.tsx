import { muat } from "@/lib/halaman";
import { gudangUntuk, pilihanBarang } from "@/lib/services/master";
import { hariIni } from "@/lib/format";
import { aksiAjukanKoreksi } from "@/app/aksi/stok";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, Info, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Ajukan Penyesuaian Stok" };
export default async function Baru() {
  const { d } = await muat("koreksi.buat", async (k) => ({ gudang: await gudangUntuk(k, "koreksi.buat"), barang: await pilihanBarang(k) }));
  return (
    <>
      <JudulHalaman judul="Ajukan Penyesuaian Stok" kembali={{ href: "/stok/koreksi", label: "Koreksi Stok" }} />
      <FormAksi jagaPerubahan aksi={aksiAjukanKoreksi}>
        <Info>Isi <b>selisih</b>, bukan jumlah akhir. Contoh: catatan 10, hitung fisik 8 → isi −2. Pengajuan ini harus disetujui oleh orang lain yang berwenang.</Info>
        <Kartu judul="Keterangan">
          <div className="grid gap-4 sm:grid-cols-2">
            <Pilihan label="Gudang" name="gudangId" wajib opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} />
            <Isian label="Tanggal hitung" name="tanggal" type="date" wajib defaultValue={hariIni()} max={hariIni()} />
          </div>
          <div className="mt-4"><AreaTeks label="Alasan" name="alasan" wajib placeholder="mis. hasil stock opname bulanan" /></div>
        </Kartu>
        <Kartu judul="Barang dan selisih"><BarisEditor barang={d.barang} mode="selisih" /></Kartu>
        <BilahAksi><TombolLink href="/stok/koreksi" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Ajukan untuk persetujuan</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
