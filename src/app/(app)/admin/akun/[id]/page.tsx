import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { detailAkun, pilihanPeranFungsional, riwayatAkun } from "@/lib/services/akun";
import { daftarKaryawan } from "@/lib/services/karyawan";
import { pilihan } from "@/lib/services/master";
import { JENIS_PERSETUJUAN } from "@/lib/izin";
import { waktu } from "@/lib/format";
import {
  aksiBukaKunci, aksiHapusPenugasan, aksiHapusPeran, aksiResetMfa, aksiResetPassword, aksiTambahPenugasan, aksiTambahPeran, aksiUbahAkun,
} from "@/app/aksi/akun";
import { AreaTeks, FormAksi, Isian, Pilihan, TombolKirim } from "@/components/form";
import { Info, JudulHalaman, Kartu, Lencana, Rincian } from "@/components/ui";
import { LABEL_PERAN, StatusAkun } from "../status";

export const metadata = { title: "Akun" };
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PETUNJUK_VERIFIKASI = "Tulis cara Anda memastikan ini benar pemilik akun, mis. 'KTP dicek langsung di kantor'. Tercatat di jejak audit.";

export default async function DetailAkun({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { u, d } = await muat("akun.kelola", async (k) => ({
    a: (await detailAkun(k, id)) as R | null, peranOpsi: await pilihanPeranFungsional(k), lok: await pilihan(k),
    karyawan: await daftarKaryawan(k, {}), riwayat: await riwayatAkun(k, id),
  }));
  const a = d.a;
  if (!a) notFound();
  const diri = a.id === u.id;
  const terkunci = a.terkunci_sampai && new Date(a.terkunci_sampai) > new Date();
  const karyawanOpsi = d.karyawan.filter((x) => !x.login_id || x.id === a.karyawan_id);
  const lokasiOpsi = [
    ...d.lok.site.map((s) => ({ nilai: `site:${s.id}`, label: `Site: ${s.nama} (semua gudangnya)` })),
    ...d.lok.gudang.map((g) => ({ nilai: `gudang:${g.id}`, label: `Gudang: ${g.nama} (${g.site})` })),
  ];

  return (
    <>
      <JudulHalaman judul={a.nama_tampil} sub={<span className="font-mono">{a.login_id}</span>} kembali={{ href: "/admin/akun", label: "Akun & Akses" }}
        status={<StatusAkun r={a as never} />} />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          {diri && <Info>Ini akun Anda sendiri. Anda tidak bisa mengubah peran, menonaktifkan, mereset password atau MFA akun sendiri lewat halaman ini.</Info>}
          <Kartu judul="Ringkasan">
            <Rincian data={[
              ["Peran dasar", LABEL_PERAN[a.peran_dasar]], ["Data karyawan", a.karyawan_nama ? `${a.karyawan_nama}${a.nomor_karyawan ? ` (${a.nomor_karyawan})` : ""}` : "Tidak dihubungkan"],
              ["Verifikasi 2 langkah", a.mfa_aktif ? "Aktif" : a.peran_dasar === "KARYAWAN" ? "Tidak wajib" : "Belum dipasang"],
              ["Terakhir masuk", waktu(a.terakhir_login)], ["Dibuat", waktu(a.dibuat_pada)],
              ["Terkunci sampai", terkunci ? waktu(a.terkunci_sampai) : "—"],
            ]} />
          </Kartu>

          <Kartu judul="Data akun & status">
            <FormAksi aksi={aksiUbahAkun} konfirmasi="Simpan perubahan akun? Bila peran diubah atau akun dinonaktifkan, semua sesi akun ini dikeluarkan.">
              <input type="hidden" name="id" value={a.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Isian label="Nama tampil" name="namaTampil" wajib defaultValue={a.nama_tampil} />
                <Pilihan label="Peran dasar" name="peranDasar" wajib kosong={null} defaultValue={a.peran_dasar} disabled={diri}
                  opsi={Object.entries(LABEL_PERAN).map(([nilai, label]) => ({ nilai, label }))}
                  petunjuk={a.peran_dasar === "KARYAWAN" ? "Mengubah dari Karyawan akan mencabut semua peran fungsionalnya." : undefined} />
                <Pilihan label="Status" name="aktif" wajib kosong={null} defaultValue={a.aktif ? "1" : "0"} disabled={diri}
                  opsi={[{ nilai: "1", label: "Aktif — boleh masuk" }, { nilai: "0", label: "Nonaktif — tidak bisa masuk" }]} />
                <Pilihan label="Data karyawan" name="karyawanId" defaultValue={a.karyawan_id ?? ""} kosong="— Tidak dihubungkan —"
                  opsi={karyawanOpsi.map((x) => ({ nilai: x.id, label: `${x.nama}${x.nomor_karyawan ? ` (${x.nomor_karyawan})` : ""}` }))} />
              </div>
              {/* Kolom yang dinonaktifkan tidak ikut terkirim; kirim nilai lama agar tidak dianggap berubah. */}
              {diri && <><input type="hidden" name="peranDasar" value={a.peran_dasar} /><input type="hidden" name="aktif" value="1" /></>}
              <TombolKirim>Simpan</TombolKirim>
            </FormAksi>
          </Kartu>

          {a.peran_dasar === "KARYAWAN" && (
            <Kartu judul="Hak akses (peran fungsional)">
              <p className="mb-3 text-sm text-gray-600">Karyawan hanya bisa membuka modul dari peran yang diberikan, dan hanya di lokasi yang ditentukan.</p>
              {a.peran.length ? (
                <ul className="mb-4 divide-y divide-gray-100">{(a.peran as R[]).map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span><span className="font-medium">{p.nama}</span><span className="block text-xs text-gray-500">{p.gudang ? `Gudang ${p.gudang}` : p.site ? `Site ${p.site}` : "Semua lokasi"}</span></span>
                    <FormAksi aksi={aksiHapusPeran} konfirmasi={`Cabut peran ${p.nama}?`} className="!space-y-1">
                      <input type="hidden" name="id" value={a.id} /><input type="hidden" name="barisId" value={p.id} />
                      <TombolKirim gaya="bahaya">Cabut</TombolKirim>
                    </FormAksi>
                  </li>
                ))}</ul>
              ) : <p className="mb-4 text-sm text-gray-500">Belum ada peran. Akun ini hanya bisa melihat beranda.</p>}
              <FormAksi aksi={aksiTambahPeran} kosongkanSetelahBerhasil>
                <input type="hidden" name="id" value={a.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Pilihan label="Peran" name="peranKode" wajib opsi={d.peranOpsi.map((p) => ({ nilai: p.kode, label: p.nama }))} />
                  <Pilihan label="Berlaku di" name="lokasi" kosong="Semua lokasi" opsi={lokasiOpsi} />
                </div>
                <TombolKirim gaya="garis"><i className="ri-add-line" aria-hidden /> Tambah peran</TombolKirim>
              </FormAksi>
            </Kartu>
          )}

          {a.peran_dasar !== "ADMIN" && (
            <Kartu judul="Kewenangan persetujuan">
              <p className="mb-3 text-sm text-gray-600">Dokumen yang boleh disetujui akun ini. Tetap tidak bisa menyetujui dokumen buatan sendiri.</p>
              {a.tugas.length ? (
                <ul className="mb-4 divide-y divide-gray-100">{(a.tugas as R[]).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span><span className="font-medium">{JENIS_PERSETUJUAN[t.jenis_dokumen as keyof typeof JENIS_PERSETUJUAN] ?? t.jenis_dokumen}</span><span className="block text-xs text-gray-500">{t.site ? `Site ${t.site}` : "Semua site"}</span></span>
                    <FormAksi aksi={aksiHapusPenugasan} konfirmasi="Cabut kewenangan persetujuan ini?" className="!space-y-1">
                      <input type="hidden" name="id" value={a.id} /><input type="hidden" name="barisId" value={t.id} />
                      <TombolKirim gaya="bahaya">Cabut</TombolKirim>
                    </FormAksi>
                  </li>
                ))}</ul>
              ) : <p className="mb-4 text-sm text-gray-500">Belum punya kewenangan persetujuan.</p>}
              {diri ? <Info>Tidak seorang pun boleh memberi dirinya sendiri kewenangan persetujuan.</Info> : (
                <FormAksi aksi={aksiTambahPenugasan} kosongkanSetelahBerhasil>
                  <input type="hidden" name="id" value={a.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Pilihan label="Jenis dokumen" name="jenis" wajib opsi={Object.entries(JENIS_PERSETUJUAN).map(([nilai, label]) => ({ nilai, label }))} />
                    <Pilihan label="Untuk site" name="siteId" kosong="Semua site" opsi={d.lok.site.map((s) => ({ nilai: s.id, label: s.nama }))} />
                  </div>
                  <TombolKirim gaya="garis"><i className="ri-add-line" aria-hidden /> Tambah kewenangan</TombolKirim>
                </FormAksi>
              )}
            </Kartu>
          )}
        </div>

        <div className="space-y-5 lg:col-span-2">
          {!diri && (
            <Kartu judul={<span className="flex items-center gap-2"><i className="ri-key-2-line text-ktu-red" aria-hidden />Reset password</span>}>
              <FormAksi aksi={aksiResetPassword} konfirmasi="Reset password akun ini? Password lama langsung tidak berlaku dan semua sesinya dikeluarkan.">
                <input type="hidden" name="id" value={a.id} />
                <p className="text-sm text-gray-600">Lakukan hanya setelah memastikan identitas pemilik akun. Sistem membuat password sementara yang wajib diganti saat masuk.</p>
                <AreaTeks label="Cara verifikasi identitas" name="verifikasi" wajib rows={2} petunjuk={PETUNJUK_VERIFIKASI} />
                <TombolKirim gaya="utama">Reset password</TombolKirim>
              </FormAksi>
            </Kartu>
          )}
          {terkunci && (
            <Kartu judul="Buka kunci akun">
              <FormAksi aksi={aksiBukaKunci}>
                <input type="hidden" name="id" value={a.id} />
                <p className="text-sm text-gray-600">Akun terkunci karena terlalu banyak percobaan password salah. Bila pemiliknya lupa password, gunakan Reset password.</p>
                <AreaTeks label="Alasan" name="alasan" wajib rows={2} />
                <TombolKirim gaya="garis">Buka kunci</TombolKirim>
              </FormAksi>
            </Kartu>
          )}
          {!diri && a.mfa_aktif && (
            <Kartu judul="Reset verifikasi 2 langkah">
              <FormAksi aksi={aksiResetMfa} konfirmasi="Reset verifikasi 2 langkah? Pemilik akun harus memasang ulang aplikasi authenticator.">
                <input type="hidden" name="id" value={a.id} />
                <p className="text-sm text-gray-600">Untuk pemilik akun yang kehilangan HP atau aplikasi authenticator-nya.</p>
                <AreaTeks label="Cara verifikasi identitas" name="verifikasi" wajib rows={2} petunjuk={PETUNJUK_VERIFIKASI} />
                <TombolKirim gaya="bahaya">Reset verifikasi 2 langkah</TombolKirim>
              </FormAksi>
            </Kartu>
          )}
          <Kartu judul="Jejak audit akun" aksi={<span className="text-xs text-gray-500">10 terakhir</span>}>
            {d.riwayat.length ? (
              <ol className="-my-1 divide-y divide-gray-100 text-sm">{(d.riwayat as R[]).slice(0, 10).map((r, i) => (
                <li key={i} className="py-2">
                  <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs">{r.aksi}</span><Lencana status={r.hasil} /></div>
                  <p className="text-xs text-gray-500">{waktu(r.waktu)} · {r.login_id ?? "sistem"}{r.alasan ? ` · ${r.alasan}` : ""}</p>
                </li>
              ))}</ol>
            ) : <p className="text-sm text-gray-500">Belum ada catatan.</p>}
            <Link href={`/admin/audit?pengguna=${a.id}`} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-gray-600 hover:text-primary">Semua tindakan akun ini di Jejak Audit <i className="ri-arrow-right-line" aria-hidden /></Link>
            <p className="mt-2 text-xs text-gray-500">Catatan audit hanya bisa ditambah, tidak bisa diubah atau dihapus dari aplikasi.</p>
          </Kartu>
        </div>
      </div>
    </>
  );
}
