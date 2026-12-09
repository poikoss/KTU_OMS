import { muat } from "@/lib/halaman";
import { hariIni } from "@/lib/format";
import { pilihanRitase } from "@/lib/services/insentif";
import { aksiCatatRitase } from "@/app/aksi/lain";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { BilahAksi, JudulHalaman, Kartu, Kosong, Tertunda, TombolLink } from "@/components/ui";

export const metadata = { title: "Catat ritase" };

export default async function CatatRitase() {
  const { d } = await muat("ritase.buat", (k) => pilihanRitase(k));
  const hari = hariIni();
  return (
    <>
      <JudulHalaman judul="Catat ritase" sub="Jumlah perjalanan (rit) driver per hari dan unit." kembali={{ href: "/insentif", label: "Insentif Driver" }} />
      {!d.site.length ? <Kosong judul="Anda belum ditugaskan di site mana pun" teks="Minta Admin menambahkan site pada hak akses Anda." /> : (
        <Kartu className="max-w-2xl">
          <div className="mb-4"><Tertunda kode="Q-INC">Identitas driver resmi belum ditetapkan; driver dipilih dari data karyawan aktif. Ritase yang dicatat tidak bisa diubah atau dihapus; salah catat dikoreksi lewat pengajuan yang disetujui orang lain.</Tertunda></div>
          <FormAksi jagaPerubahan aksi={aksiCatatRitase} kosongkanSetelahBerhasil konfirmasi="Simpan ritase ini? Catatan tidak bisa diubah atau dihapus; koreksi butuh persetujuan.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Isian label="Tanggal" name="tanggal" type="date" wajib defaultValue={hari} max={hari} />
              <Pilihan label="Site" name="siteId" wajib opsi={d.site.map((s) => ({ nilai: s.id, label: s.nama }))} kosong={d.site.length > 1 ? "— Pilih site —" : null} />
            </div>
            <Pilihan label="Driver" name="driverKaryawanId" wajib kosong="— Pilih driver —"
              opsi={d.driver.map((x) => ({ nilai: x.id, label: [x.nama, x.nomor_karyawan, x.jabatan].filter(Boolean).join(" · ") }))} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Isian label="Unit" name="unit" wajib maxLength={40} placeholder="Nomor/kode unit" />
              <Isian label="Jumlah rit" name="jumlahRit" type="number" inputMode="numeric" wajib min={0} max={200} step={1} />
              <Isian label="Jam kerja" name="jamKerja" type="number" inputMode="decimal" min={0} max={24} step="0.25" />
            </div>
            <AreaTeks label="Catatan" name="catatan" rows={2} maxLength={500} />
            <BilahAksi><TombolLink href="/insentif" gaya="garis" className="min-h-12 px-4 sm:px-6">Batal</TombolLink><TombolKirim besar><i className="ri-save-3-line" aria-hidden /> Simpan ritase</TombolKirim></BilahAksi>
          </FormAksi>
        </Kartu>
      )}
    </>
  );
}
