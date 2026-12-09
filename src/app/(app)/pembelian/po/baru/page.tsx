import { muat } from "@/lib/halaman";
import { pilihan, pilihanBarang, pilihanVendor } from "@/lib/services/master";
import { daftarPenawaran, daftarPR, detailPR } from "@/lib/services/pembelian";
import { petaGudangSite } from "@/lib/services/konteks";
import { bolehDiSite } from "@/lib/izin";
import { hariIni } from "@/lib/format";
import { aksiBuatPO } from "@/app/aksi/pembelian";
import { FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BarisEditor } from "@/components/baris-editor";
import { BilahAksi, Info, JudulHalaman, Kartu, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Buat PO" };
export default async function Baru({ searchParams }: { searchParams: Promise<{ pr?: string }> }) {
  const sp = await searchParams;
  const { u, d } = await muat("po.buat", async (k) => ({
    p: await pilihan(k), barang: await pilihanBarang(k), vendor: await pilihanVendor(k), peta: await petaGudangSite(k.db),
    pr: (await daftarPR(k)).filter((x) => x.status === "DISETUJUI"), penawaran: await daftarPenawaran(k),
    dariPR: sp.pr ? await detailPR(k, sp.pr) : null,
  }));
  const site = d.p.site.filter((s) => bolehDiSite(u, "po.buat", s.id, d.peta));
  const awal = d.dariPR?.baris.map((b: Record<string, string>) => ({ barangId: b.barang_id ?? "", luar: !b.barang_id, deskripsi: b.deskripsi, partNumber: b.part_number ?? "", satuan: b.satuan, qty: String(Number(b.qty)) }));
  return (
    <>
      <JudulHalaman judul="Buat Purchase Order" kembali={{ href: "/pembelian/po", label: "Purchase Order" }}
        sub="PO baru berstatus menunggu persetujuan. Pembuat PO tidak bisa menyetujui PO-nya sendiri." />
      <FormAksi jagaPerubahan aksi={aksiBuatPO}>
        {d.dariPR && <Info>Barang diisi dari permintaan <b>{d.dariPR.nomor}</b>. Lengkapi harga sesuai kesepakatan dengan vendor.</Info>}
        <Kartu judul="Pesanan">
          <div className="grid gap-4 sm:grid-cols-2">
            <Pilihan label="Vendor" name="vendorId" wajib opsi={d.vendor.map((v) => ({ nilai: v.id, label: v.nama }))} />
            <Isian label="Tanggal PO" name="tanggal" type="date" wajib defaultValue={hariIni()} />
            <Pilihan label="Site tujuan" name="siteTujuanId" wajib opsi={site.map((s) => ({ nilai: s.id, label: s.nama }))} defaultValue={d.dariPR?.site_id} />
            <Pilihan label="Gudang tujuan" name="gudangTujuanId" opsi={d.p.gudang.map((g) => ({ nilai: g.id, label: `${g.nama} (${g.site})` }))} kosong="— Ditentukan saat barang datang —" />
            <Pilihan label="Dari permintaan (PR)" name="prId" opsi={d.pr.map((p) => ({ nilai: p.id, label: `${p.nomor} · ${p.site}` }))} kosong="— Tanpa PR —" defaultValue={d.dariPR?.id} />
            <Pilihan label="Dari penawaran" name="penawaranId" opsi={d.penawaran.map((p) => ({ nilai: p.id, label: `${p.nomor} · ${p.vendor}` }))} kosong="— Tanpa penawaran —" />
          </div>
        </Kartu>
        <Kartu judul="Barang dan harga pesanan"><BarisEditor barang={d.barang} mode="harga" boleLuarMaster awal={awal} /></Kartu>
        <Kartu judul="Potongan, pajak, dan biaya dokumen">
          <div className="space-y-4">
            <Tertunda kode="Q-PO-3">Aturan PPN belum ditetapkan. Isi nilai PPN persis seperti tertulis di dokumen; sistem tidak menghitung pajak.</Tertunda>
            <div className="grid gap-4 sm:grid-cols-2">
              <Isian label="Diskon dokumen (Rp)" name="diskonDokumen" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="PPN sesuai dokumen (Rp)" name="ppnNilai" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="Keterangan PPN" name="ppnKeterangan" placeholder="mis. PPN tertera di PO" />
              <Isian label="Biaya tambahan (Rp)" name="biayaTambahan" type="number" step="any" min="0" inputMode="decimal" />
              <Isian label="Keterangan biaya" name="biayaKeterangan" placeholder="mis. ongkos kirim" />
              <Isian label="Total tertulis di PO (Rp)" name="totalTertulis" type="number" step="any" inputMode="decimal" petunjuk="Bila berbeda dari hitungan sistem, akan ditandai." />
            </div>
          </div>
        </Kartu>
        <BilahAksi><TombolLink href="/pembelian/po" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar>Ajukan PO untuk persetujuan</TombolKirim></BilahAksi>
      </FormAksi>
    </>
  );
}
