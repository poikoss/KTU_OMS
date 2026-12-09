import { muat } from "@/lib/halaman";
import { pilihan, pilihanBarang } from "@/lib/services/master";
import { bolehDiSite } from "@/lib/izin";
import { petaGudangSite } from "@/lib/services/konteks";
import { hariIni } from "@/lib/format";
import { aksiBuatPR } from "@/app/aksi/pembelian";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, JudulHalaman, Kartu, TombolLink } from "@/components/ui";

export const metadata = { title: "Buat Permintaan Barang" };
export default async function Baru() {
  const { u, d } = await muat("pr.buat", async (k) => ({ p: await pilihan(k), barang: await pilihanBarang(k), peta: await petaGudangSite(k.db) }));
  const site = d.p.site.filter((s) => bolehDiSite(u, "pr.buat", s.id, d.peta));
  return (
    <>
      <JudulHalaman judul="Buat Permintaan Barang" kembali={{ href: "/pembelian/pr", label: "Permintaan Barang" }} />
      <FormAksi jagaPerubahan aksi={aksiBuatPR}>
        <Kartu judul="Keterangan">
          <div className="grid gap-4 sm:grid-cols-2">
            <Pilihan label="Untuk site" name="siteId" wajib opsi={site.map((s) => ({ nilai: s.id, label: s.nama }))} kosong={site.length > 1 ? "— Pilih site —" : null} />
            <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hariIni()} />
          </div>
          <div className="mt-4"><AreaTeks label="Keperluan" name="keperluan" placeholder="mis. servis rutin unit DT-xx" /></div>
        </Kartu>
        <Kartu judul="Barang yang diminta"><BarisEditor barang={d.barang} mode="permintaan" boleLuarMaster /></Kartu>
        <BilahAksi><TombolLink href="/pembelian/pr" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Ajukan permintaan</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
