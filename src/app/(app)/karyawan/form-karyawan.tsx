import { aksiSimpanKaryawan } from "@/app/aksi/lain";
import { FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { Tertunda } from "@/components/ui";

type R = Record<string, string | null>;
export function FormKaryawan({ k, site }: { k?: R; site: { id: string; nama: string }[] }) {
  return (
    <FormAksi aksi={aksiSimpanKaryawan}>
      {k && <input type="hidden" name="id" value={k.id ?? ""} />}
      <Tertunda kode="Q-EMP-1/3">Format nomor karyawan dan daftar jabatan resmi belum ditetapkan; isi sesuai catatan HR saat ini.</Tertunda>
      <div className="grid gap-4 sm:grid-cols-2">
        <Isian label="Nama lengkap" name="nama" wajib defaultValue={k?.nama ?? ""} />
        <Isian label="Nomor karyawan" name="nomorKaryawan" defaultValue={k?.nomor_karyawan ?? ""} />
        <Isian label="Jabatan" name="jabatan" defaultValue={k?.jabatan ?? ""} />
        <Pilihan label="Site" name="siteId" opsi={site.map((s) => ({ nilai: s.id, label: s.nama }))} defaultValue={k?.site_id ?? ""} />
        <Isian label="Status kepegawaian" name="statusKepegawaian" defaultValue={k?.status_kepegawaian ?? ""} placeholder="sesuai istilah HR" />
        <Isian label="Tanggal masuk" name="tanggalMasuk" type="date" defaultValue={k?.tanggal_masuk ?? ""} />
        <Pilihan label="Status" name="statusAktif" wajib kosong={null} opsi={[{ nilai: "AKTIF", label: "Aktif" }, { nilai: "NONAKTIF", label: "Nonaktif" }]} defaultValue={k?.status_aktif ?? "AKTIF"} />
      </div>
      <TombolKirim>{k ? "Simpan perubahan" : "Tambah karyawan"}</TombolKirim>
    </FormAksi>
  );
}
