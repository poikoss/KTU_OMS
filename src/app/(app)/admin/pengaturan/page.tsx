import Link from "next/link";
import { muat } from "@/lib/halaman";
import { waktu } from "@/lib/format";
import { DIAM_JAM, UMUR_JAM } from "@/lib/auth";
import { BATAS_GAGAL_AKUN, BATAS_GAGAL_IP, KUNCI_MENIT } from "@/lib/masuk";
import { DEFINISI_PENGATURAN, KEPUTUSAN_TERTUNDA, daftarPengaturan, type BarisPengaturan } from "@/lib/services/pengaturan";
import { aksiUbahPengaturan } from "@/app/aksi/pengaturan";
import { AreaTeks, FormAksi, Isian, TombolKirim } from "@/components/form";
import { Info, JudulHalaman, Kartu, Rincian, Tertunda, cx } from "@/components/ui";

export const metadata = { title: "Pengaturan" };

function StatusKeputusan({ p }: { p: BarisPengaturan }) {
  if (!p.ada) return <Info nada="bahaya">Belum dikonfigurasi di database. Fitur yang memakai pengaturan ini tidak bisa berjalan sampai pengaturannya dibuat lewat migrasi.</Info>;
  if (p.status === "DIKONFIRMASI") return (
    <Info nada="baik">Dikonfirmasi KTU · dasar: <b className="break-words">{p.rujukanKeputusan}</b>{p.diubahOleh ? <> · dicatat {p.diubahOleh}, {waktu(p.diubahPada)}</> : null}</Info>
  );
  return <Tertunda kode={p.tertunda}>Nilai di bawah adalah <b>default sementara</b> dari rancangan sistem, bukan keputusan perusahaan.</Tertunda>;
}

function FormUbah({ p }: { p: BarisPengaturan }) {
  return (
    <details className="group mt-5 rounded-xl border border-gray-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-primary">
        <span><i className="ri-edit-line mr-2" aria-hidden />{p.status === "DIKONFIRMASI" ? "Ubah berdasarkan keputusan KTU baru" : "Catat keputusan KTU"}</span>
        <i className="ri-arrow-down-s-line text-lg transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <FormAksi aksi={aksiUbahPengaturan} className="space-y-4 border-t border-gray-100 p-4"
        konfirmasi={`Simpan pengaturan "${p.judul}"? Perubahan langsung berlaku untuk semua pengguna pada transaksi berikutnya dan tercatat di jejak audit.`}>
        <input type="hidden" name="kunci" value={p.kunci} />
        <input type="hidden" name="versi" value={p.versi} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-gray-800">Nilai yang diputuskan <span className="text-ktu-red">*</span></legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {p.opsi.map((o) => (
              <div key={o.nilai} className="rounded-xl border border-gray-200 p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-gray-50">
                <label className="flex cursor-pointer gap-3">
                  <input type="radio" name="pilihan" value={o.nilai} defaultChecked={o.nilai === p.pilihan} required className="mt-1 accent-[var(--color-primary)]" />
                  <span className="min-w-0"><span className="font-medium text-primary">{o.label}</span><span className="mt-0.5 block text-gray-600">{o.ket}</span></span>
                </label>
                {o.angka && (
                  <div className="mt-2 flex items-center gap-2 pl-7">
                    <input type="number" name={`angka_${o.nilai}`} aria-label={o.angka.label} inputMode="numeric" min={o.angka.min} max={o.angka.max} step={1}
                      defaultValue={p.pilihan === o.nilai ? (p.angka ?? "") : ""}
                      className="block min-h-11 w-28 rounded-button border border-gray-300 bg-white px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-primary/20" />
                    <span className="text-gray-600">{o.angka.satuan}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </fieldset>
        <Isian label="Dasar keputusan KTU" name="rujukan" wajib maxLength={200} defaultValue={p.rujukanKeputusan ?? ""} petunjuk="Nomor memo, notulen rapat, atau surat yang memuat keputusan ini." />
        <AreaTeks label="Alasan perubahan" name="alasan" wajib minLength={10} maxLength={1000} petunjuk="Tercatat di jejak audit bersama nilai sebelum dan sesudah." />
        <label className="flex items-start gap-3 text-sm text-gray-700">
          <input type="checkbox" name="yakin" value="1" required className="mt-1 accent-[var(--color-primary)]" />
          <span>Saya memastikan nilai ini sudah diputuskan KTU dan memahami dampaknya pada transaksi berikutnya.</span>
        </label>
        <TombolKirim>Simpan pengaturan</TombolKirim>
      </FormAksi>
    </details>
  );
}

export default async function Pengaturan() {
  const { d } = await muat("konfigurasi.lihat", (k) => daftarPengaturan(k));
  return (
    <>
      <JudulHalaman judul="Pengaturan"
        sub={d.bolehUbah ? "Kebijakan operasional yang dipakai sistem. Setiap perubahan wajib menyebut dasar keputusan KTU dan tercatat di jejak audit."
          : "Kebijakan operasional yang dipakai sistem. Anda dapat melihat; perubahan hanya oleh Admin berdasarkan keputusan KTU."} />

      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Kebijakan operasional</h2>
      <div className="mb-10 grid gap-5 xl:grid-cols-2">
        {d.pengaturan.map((p) => {
          const kini = p.opsi.find((o) => o.nilai === p.pilihan);
          return (
            <Kartu key={p.kunci} judul={p.judul} id={p.kunci}>
              <p className="mb-4 text-sm text-gray-600">{p.ringkas}</p>
              <StatusKeputusan p={p} />
              {p.ada && (
                <dl className="mt-4 space-y-3 text-sm">
                  <div><dt className="text-gray-500">Berlaku sekarang</dt>
                    <dd className={cx("mt-0.5 font-semibold", kini ? "text-primary" : "text-ktu-red")}>{kini ? `${kini.label}${kini.angka && p.angka !== null ? `: ${p.angka} ${kini.angka.satuan}` : ""}` : "Nilai di database tidak dikenali. Catat keputusan KTU untuk memperbaikinya."}</dd>
                    {kini && <dd className="mt-0.5 text-gray-600">{kini.ket}</dd>}</div>
                  <div><dt className="text-gray-500">Dipakai di</dt><dd className="mt-0.5 text-gray-800">{p.dipakaiDi}</dd></div>
                </dl>
              )}
              {d.bolehUbah && p.ada && <FormUbah p={p} />}
            </Kartu>
          );
        })}
      </div>

      {d.arahan && (
        <Kartu judul="Arahan manajemen" className="mb-10"
          aksi={d.bolehArahan && <Link href="/#arahan" className="text-sm font-medium text-gray-600 hover:text-primary">Ubah di Beranda →</Link>}>
          <p className="whitespace-pre-line text-sm text-gray-800">{d.arahan.teks || "—"}</p>
          {d.arahan.diubahOleh && <p className="mt-3 text-xs text-gray-500">Terakhir diubah {d.arahan.diubahOleh}, {waktu(d.arahan.diubahPada)}</p>}
        </Kartu>
      )}

      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Keamanan</h2>
      <Kartu className="mb-10">
        <p className="mb-5 text-sm text-gray-600">Kontrol keamanan ditetapkan di sistem dan sengaja <b>tidak dapat diubah atau dilonggarkan</b> dari aplikasi.</p>
        <Rincian data={[
          ["MFA (kode autentikator)", "Wajib untuk Admin dan Manajemen"],
          ["Batas umur sesi", `${UMUR_JAM} jam, lalu wajib masuk lagi`],
          ["Keluar otomatis bila tidak aktif", `${DIAM_JAM} jam`],
          ["Akun dikunci", `Setelah ${BATAS_GAGAL_AKUN} kali salah berturut-turut, selama ${KUNCI_MENIT} menit`],
          ["Batas percobaan per alamat IP", `${BATAS_GAGAL_IP} kali per 15 menit`],
          ["Persetujuan", "Pembuat tidak boleh menyetujui ajuannya sendiri"],
          ["Jejak audit", "Tidak dapat diubah atau dihapus"],
        ]} />
      </Kartu>

      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Keputusan KTU yang masih tertunda</h2>
      <Kartu className="mb-10">
        <p className="mb-4 text-sm text-gray-600">Kebijakan berikut belum diputuskan sehingga <b>tidak dapat diatur dari aplikasi</b>. Sistem memakai perilaku aman di kolom &ldquo;Sementara&rdquo;.</p>
        <ul className="divide-y divide-gray-100">
          {KEPUTUSAN_TERTUNDA.map((q) => (
            <li key={q.kode} className="grid gap-1 py-3 text-sm sm:grid-cols-[7rem_1fr_1fr] sm:gap-4">
              <span className="font-mono text-xs font-medium text-amber-800">{q.kode}</span>
              <span className="font-medium text-gray-900">{q.judul}</span>
              <span className="text-gray-600"><span className="sm:hidden">Sementara: </span>{q.kini}</span>
            </li>
          ))}
        </ul>
      </Kartu>

      {d.lain.length > 0 && d.bolehUbah && (
        <div className="mb-10"><Info>Ada pengaturan di database yang tidak dikelola halaman ini: <b>{d.lain.join(", ")}</b>. Nilainya tidak ditampilkan dan tidak dapat diubah dari sini.</Info></div>
      )}

      {d.riwayat.length > 0 && (
        <Kartu judul="Riwayat perubahan" aksi={<Link href="/admin/audit?modul=pengaturan" className="text-sm font-medium text-gray-600 hover:text-primary">Semua di Jejak Audit →</Link>}>
          <ul className="divide-y divide-gray-100 text-sm">
            {d.riwayat.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <Link href={`/admin/audit/${a.id}`} className="font-medium text-primary hover:underline">{(a.entitas_id && DEFINISI_PENGATURAN[a.entitas_id]?.judul) ?? a.entitas_id ?? a.aksi}</Link>
                <span className="text-gray-600">{a.nama ?? a.login_id} · {waktu(a.waktu)}</span>
              </li>
            ))}
          </ul>
        </Kartu>
      )}
    </>
  );
}
