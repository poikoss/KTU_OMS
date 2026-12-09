import { muat } from "@/lib/halaman";
import { pilihanBarang, pilihanVendor } from "@/lib/services/master";
import { daftarPR } from "@/lib/services/pembelian";
import { hariIni } from "@/lib/format";
import { aksiBuatPenawaran } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Catat Penawaran" };
export default async function Baru() {
  const { d } = await muat("po.buat", async (k) => ({ vendor: await pilihanVendor(k), barang: await pilihanBarang(k), pr: (await daftarPR(k)).filter((p) => p.status === "DISETUJUI") }));
  return (
    <>
      <JudulHalaman judul="Catat Penawaran Vendor" kembali={{ href: "/pembelian/penawaran", label: "Penawaran" }} />
      <FormAksi jagaPerubahan aksi={aksiBuatPenawaran}>
        <Kartu judul="Dokumen penawaran">
          <div className="grid gap-4 sm:grid-cols-2">
            <Pilihan label="Vendor" name="vendorId" wajib opsi={d.vendor.map((v) => ({ nilai: v.id, label: v.nama }))} />
            <Isian label="Nomor dari vendor" name="nomorVendor" />
            <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} />
            <Isian label="Berlaku sampai" name="berlakuSampai" type="date" />
            <Pilihan label="Untuk permintaan (PR)" name="prId" opsi={d.pr.map((p) => ({ nilai: p.id, label: `${p.nomor} · ${p.site}` }))} kosong="— Tidak terkait PR —" />
            <Isian label="Total tertulis di dokumen (Rp)" name="totalTertulis" type="number" step="any" inputMode="decimal" petunjuk="Akan dibandingkan dengan hitungan sistem." />
          </div>
          <div className="mt-4"><AreaTeks label="Catatan" name="catatan" rows={2} /></div>
        </Kartu>
        <Kartu judul="Barang dan harga"><BarisEditor barang={d.barang} mode="harga" boleLuarMaster /></Kartu>
        <BilahAksi><TombolLink href="/pembelian/penawaran" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Simpan penawaran</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
