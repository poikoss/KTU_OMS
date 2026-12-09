import { muat } from "@/lib/halaman";
import { gudangUntuk, pilihan, pilihanBarang, pilihanDriver } from "@/lib/services/master";
import { hariIni } from "@/lib/format";
import { aksiBuatSJ } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, JudulHalaman, Kartu, Kosong, TombolLink } from "@/components/ui";

export const metadata = { title: "Buat Surat Jalan" };
export default async function Baru() {
  const { d } = await muat("sj.buat", async (k) => ({ gudang: await gudangUntuk(k, "sj.buat"), p: await pilihan(k), barang: await pilihanBarang(k), driver: await pilihanDriver(k) }));
  return (
    <>
      <JudulHalaman judul="Buat Surat Jalan" sub="Disimpan sebagai draf. Stok baru berkurang saat tombol Kirim ditekan." kembali={{ href: "/surat-jalan", label: "Surat Jalan" }} />
      {!d.gudang.length ? <Kosong judul="Anda tidak ditugaskan di gudang mana pun" /> : (
        <FormAksi jagaPerubahan aksi={aksiBuatSJ}>
          <Kartu judul="Pengiriman">
            <div className="grid gap-4 sm:grid-cols-2">
              <Pilihan label="Dari gudang" name="gudangAsalId" wajib opsi={d.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} kosong={d.gudang.length > 1 ? "— Pilih —" : null} />
              <Pilihan label="Ke site" name="siteTujuanId" wajib opsi={d.p.site.map((s) => ({ nilai: s.id, label: s.nama }))} />
              <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} />
              <Isian label="Tujuan rinci" name="tujuanKeterangan" placeholder="mis. workshop, unit tertentu" />
              <Isian label="Nama penerima" name="penerimaNama" />
              <Isian label="Kendaraan" name="kendaraan" placeholder="No. polisi / unit" />
              <Pilihan label="Driver (karyawan)" name="driverKaryawanId" opsi={d.driver.map((x) => ({ nilai: x.id, label: `${x.nama}${x.nomor_karyawan ? ` (${x.nomor_karyawan})` : ""}` }))} kosong="— Bukan karyawan / isi nama —" />
              <Isian label="Nama driver (bila bukan karyawan)" name="driverNama" />
            </div>
            <div className="mt-4"><AreaTeks label="Catatan" name="catatan" rows={2} /></div>
          </Kartu>
          <Kartu judul="Barang dikirim"><BarisEditor barang={d.barang} mode="permintaan" /></Kartu>
          <BilahAksi><TombolLink href="/surat-jalan" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Simpan draf</TombolKirim></BilahAksi>
        </FormAksi>
      )}
    </>
  );
}
