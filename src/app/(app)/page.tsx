import Link from "next/link";
import { muat } from "@/lib/halaman";
import { daftarAudit, dasbor } from "@/lib/services/beranda";
import { JENIS_PERSETUJUAN, adaPenugasan, punya } from "@/lib/izin";
import { sudahAda } from "@/lib/navigasi";
import { angka, tanggal, waktu } from "@/lib/format";
import { Info, Kartu, Kosong, Lencana, Statistik, Tertunda, cx, kelasTombol } from "@/components/ui";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { aksiUbahArahan } from "@/app/aksi/umum";

export const metadata = { title: "Beranda" };

type Audit = { id: string; aksi: string; hasil: string; login_id: string | null; waktu: string };

/** Tautan hanya bila halamannya sudah ada. */
const ke = (href: string) => (sudahAda(href) ? href : undefined);
const tautanKecil = "text-sm font-medium text-gray-500 transition-colors hover:text-primary";
const daftar = "-my-2 divide-y divide-gray-100";
const barisTautan = "flex items-center justify-between gap-3 py-3 transition-colors hover:text-ktu-red";
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Baris angka kecil di dalam kartu ringkasan; tidak dirender bila datanya tidak boleh dilihat. */
function Angka({ label, nilai, href, tanda }: { label: string; nilai: number | undefined; href?: string; tanda?: boolean }) {
  if (nilai === undefined) return null;
  const isi = (<><span className="text-sm text-gray-600">{label}</span><span className={cx("angka text-sm font-semibold", tanda && nilai > 0 ? "text-ktu-red" : "text-primary")}>{angka(nilai)}</span></>);
  return <li>{href && sudahAda(href) ? <Link href={href} className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:text-ktu-red">{isi}</Link> : <div className="flex items-center justify-between gap-3 py-2.5">{isi}</div>}</li>;
}

function DaftarAktivitas({ data, tampilPelaku }: { data: { id: string; aksi: string; hasil: string; waktu: string; login_id?: string | null }[]; tampilPelaku: boolean }) {
  if (!data.length) return <p className="text-sm text-gray-500">Belum ada aktivitas.</p>;
  return (
    <ol className={daftar}>
      {data.map((a) => (
        <li key={a.id} className="py-2.5">
          <div className="flex items-center justify-between gap-2"><span className="truncate font-mono text-xs text-gray-800">{a.aksi}</span><Lencana status={a.hasil} /></div>
          <p className="mt-0.5 text-xs text-gray-500">{waktu(a.waktu)}{tampilPelaku ? ` · ${a.login_id ?? "sistem"}` : ""}</p>
        </li>
      ))}
    </ol>
  );
}

export default async function Beranda({ searchParams }: { searchParams: Promise<{ pesan?: string }> }) {
  const { u, d } = await muat("dashboard.lihat", async (k) => ({
    r: await dasbor(k),
    audit: punya(k.u, "audit.lihat") ? ((await daftarAudit(k, { batas: 8 })) as Audit[]) : null,
  }));
  const { r, audit } = d;
  const sp = await searchParams;
  const jam = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Jakarta" }));
  const sapa = jam < 11 ? "Selamat pagi" : jam < 15 ? "Selamat siang" : jam < 18 ? "Selamat sore" : "Selamat malam";

  const tugas = [
    punya(u, "stok.masuk.buat") && { href: "/stok/masuk", label: "Catat Barang Masuk", ikon: "ri-inbox-archive-line" },
    punya(u, "stok.keluar.buat") && { href: "/stok/keluar", label: "Catat Barang Keluar", ikon: "ri-inbox-unarchive-line" },
    punya(u, "sj.buat") && { href: "/surat-jalan/baru", label: "Buat Surat Jalan", ikon: "ri-truck-line" },
    punya(u, "sj.terima") && { href: "/surat-jalan?status=DIKIRIM", label: "Terima Kiriman", ikon: "ri-checkbox-circle-line" },
    punya(u, "pr.buat") && { href: "/pembelian/pr/baru", label: "Buat Permintaan Barang", ikon: "ri-file-list-3-line" },
    punya(u, "po.buat") && { href: "/pembelian/po/baru", label: "Buat Purchase Order", ikon: "ri-shopping-bag-3-line" },
    punya(u, "karyawan.kelola") && { href: "/karyawan/baru", label: "Tambah Karyawan", ikon: "ri-user-add-line" },
    punya(u, "ritase.buat") && { href: "/insentif/ritase", label: "Catat Ritase", ikon: "ri-steering-2-line" },
    punya(u, "stok.lihat") && { href: "/stok", label: "Cek Sisa Stok", ikon: "ri-stack-line" },
    punya(u, "akun.kelola") && { href: "/admin/akun", label: "Kelola Akun", ikon: "ri-shield-user-line" },
  ].filter((t): t is { href: string; label: string; ikon: string } => !!t && sudahAda(t.href)).slice(0, 4);

  const bisaDiputus = r.ajuan.filter((a) => a.bolehPutus);
  const ajuanSayaMenunggu = r.ajuanSaya.filter((a) => a.status === "DIAJUKAN").length;
  const pimpinan = u.peran !== "KARYAWAN";
  const tren = r.tren?.some((t) => t.masuk || t.keluar || t.sj_kirim || t.po_terbit) ? r.tren : undefined;
  const puncak = Math.max(1, ...(tren ?? []).flatMap((t) => [t.masuk, t.keluar, t.sj_kirim, t.po_terbit]));

  // Angka utama mengikuti peran: pimpinan → gambaran perusahaan, karyawan → pekerjaannya sendiri.
  const stat = [
    adaPenugasan(u) && <Statistik key="putus" aksen label="Menunggu keputusan Anda" nilai={angka(bisaDiputus.length)} ikon="ri-checkbox-multiple-line" catatan="dokumen untuk disetujui" href="/persetujuan" />,
    !pimpinan && <Statistik key="saya" aksen={!adaPenugasan(u)} label="Pengajuan saya menunggu" nilai={angka(ajuanSayaMenunggu)} ikon="ri-time-line" catatan="belum diputus penyetuju" />,
    r.karyawan && <Statistik key="kry" label="Karyawan aktif" nilai={angka(r.karyawan.aktif)} ikon="ri-team-line" catatan={`${angka(r.karyawan.nonaktif)} nonaktif`} href="/karyawan" />,
    r.stok && <Statistik key="posisi" label="Posisi stok tersedia" nilai={angka(r.stok.posisiAda)} ikon="ri-stack-line" catatan={`barang × gudang, ${angka(r.stok.jumlahGudang)} gudang`} href="/stok" />,
    r.stok && <Statistik key="trx" label="Transaksi stok bulan ini" nilai={angka(r.stok.trxMasuk + r.stok.trxKeluar)} ikon="ri-arrow-up-down-line" catatan={`${angka(r.stok.trxMasuk)} masuk · ${angka(r.stok.trxKeluar)} keluar`} href="/stok/riwayat" />,
    r.distribusi && <Statistik key="sj" label="Kiriman di jalan" nilai={angka(r.distribusi.dikirim)} ikon="ri-truck-line" catatan={`${angka(r.distribusi.draf)} draf belum dikirim`} href="/surat-jalan?status=DIKIRIM" />,
    r.pengadaan?.poTerbuka !== undefined && <Statistik key="po" label="PO terbuka" nilai={angka(r.pengadaan.poTerbuka)} ikon="ri-shopping-bag-3-line" catatan={`${angka(r.pengadaan.poMenunggu ?? 0)} menunggu terbit`} href="/pembelian/po" />,
    r.pengadaan?.prMenunggu !== undefined && <Statistik key="pr" label="Permintaan menunggu" nilai={angka(r.pengadaan.prMenunggu)} ikon="ri-file-list-3-line" catatan={`${angka(r.pengadaan.prBelumPO ?? 0)} disetujui belum jadi PO`} href="/pembelian/pr" />,
    r.akun && <Statistik key="akun" label="Akun aktif" nilai={angka(r.akun.aktif)} ikon="ri-shield-user-line" catatan={`${angka(r.akun.terkunci)} terkunci`} href="/admin/akun" />,
  ].filter(Boolean).slice(0, 8);

  return (
    <div className="space-y-6">
      {sp.pesan === "password" && <Info nada="baik">Password berhasil diganti.</Info>}

      <section className="animate-masuk space-y-5">
        <div className="min-w-0">
          <p className="text-sm text-gray-500">{tanggal(new Date())}</p>
          <h1 className="mt-1 text-3xl font-bold text-primary">{sapa}, {u.nama.split(" ")[0]}.</h1>
          <p className="mt-2 text-gray-600">
            {u.peran === "ADMIN" ? "Gambaran seluruh operasional, akun, dan aktivitas sistem. Anda tetap tidak bisa menyetujui dokumen buatan sendiri." :
              u.peran === "MANAJEMEN" ? "Ringkasan operasional, tren, dan dokumen yang menunggu keputusan Anda." : "Pekerjaan Anda, status pengajuan, dan akses cepat ke modul yang diizinkan."}
          </p>
        </div>
        {tugas.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            {tugas.map((t, i) => (
              <Link key={t.href} href={t.href} className={cx(kelasTombol(i === 0 ? "utama" : "garis"), "min-w-0 justify-start px-4 py-2 text-left leading-tight max-sm:whitespace-normal sm:justify-center sm:px-6")}>
                <i className={cx(t.ikon, "shrink-0 text-base", i === 0 ? "" : "text-gray-500")} aria-hidden /><span className="min-w-0 break-words">{t.label}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {r.perhatian.length > 0 && (
        <section aria-labelledby="judul-perhatian" className="rounded-2xl bg-white p-5 shadow-md sm:p-6">
          <h2 id="judul-perhatian" className="flex items-center gap-2 text-lg font-semibold"><i className="ri-error-warning-line text-ktu-red" aria-hidden />Perlu perhatian</h2>
          <ul className="mt-3 space-y-2">
            {r.perhatian.map((p) => {
              const isi = <><span className="angka mr-1 font-semibold text-ktu-red">{angka(p.jumlah)}</span>{p.teks}</>;
              return <li key={p.kode} className="text-sm text-gray-700">{p.href && sudahAda(p.href) ? <Link href={p.href} className="hover:text-primary hover:underline">{isi}</Link> : isi}</li>;
            })}
          </ul>
        </section>
      )}

      {stat.length > 0 && <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">{stat}</div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {(r.ajuan.length > 0 || adaPenugasan(u)) && (
            <Kartu judul="Perlu keputusan" aksi={<Link href="/persetujuan" className={tautanKecil}>Semua →</Link>}>
              {r.ajuan.length ? (
                <ul className={daftar}>
                  {r.ajuan.slice(0, 6).map((a) => (
                    <li key={a.id}>
                      <Link href={a.href} className={barisTautan}>
                        <div className="min-w-0"><p className="truncate font-medium">{a.judul}</p><p className="text-xs text-gray-500">{a.nomor} · oleh {a.pembuat} · {waktu(a.waktu)}</p></div>
                        {a.bolehPutus ? <span className="shrink-0"><Lencana status="DIAJUKAN" label="Perlu keputusan" /></span> : <span className="shrink-0 text-xs text-gray-400">{a.alasan?.includes("sendiri") ? "buatan Anda" : "bukan kewenangan Anda"}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">Tidak ada dokumen yang menunggu keputusan.</p>}
            </Kartu>
          )}

          {(r.kirimanMasuk || r.drafSJSaya) && (
            <Kartu judul="Pekerjaan saya">
              {r.kirimanMasuk?.length || r.drafSJSaya?.length ? (
                <ul className={daftar}>
                  {r.kirimanMasuk?.map((s) => (
                    <li key={s.id}><Link href={`/surat-jalan/${s.id}`} className={barisTautan}>
                      <div className="min-w-0"><p className="font-medium">Konfirmasi terima {s.nomor}</p><p className="truncate text-xs text-gray-500">dari {s.gudang_asal} ke {s.site_tujuan} · {tanggal(s.tanggal)}</p></div>
                      <Lencana status="DIKIRIM" /></Link></li>
                  ))}
                  {r.drafSJSaya?.map((s) => (
                    <li key={s.id}><Link href={`/surat-jalan/${s.id}`} className={barisTautan}>
                      <div className="min-w-0"><p className="font-medium">Kirim {s.nomor}</p><p className="truncate text-xs text-gray-500">draf ke {s.site_tujuan} · {tanggal(s.tanggal)}</p></div>
                      <Lencana status="DRAF" /></Link></li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">Tidak ada kiriman yang perlu Anda konfirmasi atau kirim.</p>}
            </Kartu>
          )}

          <Kartu judul="Pengajuan saya" aksi={<span className="text-xs text-gray-500">menunggu &amp; diputus 14 hari terakhir</span>}>
            {r.ajuanSaya.length ? (
              <ul className={daftar}>
                {r.ajuanSaya.map((a) => (
                  <li key={a.jenis + a.nomor}><Link href={a.href} className={barisTautan}>
                    <div className="min-w-0"><p className="truncate font-medium">{a.judul} {a.nomor}</p>
                      <p className="text-xs text-gray-500">{JENIS_PERSETUJUAN[a.jenis]} · diajukan {waktu(a.waktu)}{a.diputus_pada ? ` · diputus ${waktu(a.diputus_pada)}` : ""}</p></div>
                    <span className="shrink-0"><Lencana status={a.status} /></span></Link></li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">Anda belum punya pengajuan yang menunggu atau baru diputus.</p>}
          </Kartu>

          {r.distribusi && r.distribusi.diJalan.length > 0 && (
            <Kartu judul="Kiriman dalam perjalanan" aksi={<Link href="/surat-jalan?status=DIKIRIM" className={tautanKecil}>Semua →</Link>}>
              <ul className={daftar}>
                {r.distribusi.diJalan.map((s) => (
                  <li key={s.id}><Link href={`/surat-jalan/${s.id}`} className={barisTautan}>
                    <div className="min-w-0"><p className="font-medium">{s.nomor}</p><p className="truncate text-xs text-gray-500">{s.gudang_asal} → {s.site_tujuan} · dikirim {waktu(s.dikirim_pada)}</p></div>
                    <span className="angka shrink-0 text-sm text-gray-600">{s.umur_hari === 0 ? "hari ini" : `${angka(s.umur_hari)} hari`}</span></Link></li>
                ))}
              </ul>
            </Kartu>
          )}

          {r.tren !== undefined && (
            <Kartu judul="Tren 6 bulan" aksi={<span className="text-xs text-gray-500">jumlah transaksi/dokumen, bukan unit</span>}>
              {tren ? (
                <div className="-mx-2 overflow-x-auto">
                  <table className="w-full min-w-[28rem] text-sm">
                    <thead><tr className="text-left text-xs text-gray-500"><th className="px-2 pb-2 font-medium">Bulan</th><th className="px-2 pb-2 font-medium">Stok masuk</th><th className="px-2 pb-2 font-medium">Stok keluar</th><th className="px-2 pb-2 font-medium">SJ dikirim</th><th className="px-2 pb-2 font-medium">PO terbit</th></tr></thead>
                    <tbody className="divide-y divide-gray-100">
                      {tren.map((t) => (
                        <tr key={t.bulan}>
                          <td className="whitespace-nowrap px-2 py-2.5 font-medium">{BULAN[Number(t.bulan.slice(5)) - 1]} {t.bulan.slice(0, 4)}</td>
                          {[t.masuk, t.keluar, t.sj_kirim, t.po_terbit].map((v, i) => (
                            <td key={i} className="px-2 py-2.5">
                              <div className="flex items-center gap-2"><span className="angka w-8 text-right">{angka(v)}</span>
                                <span className="h-1.5 flex-1 rounded-full bg-gray-100"><span className={cx("block h-1.5 rounded-full", i === 0 ? "bg-primary" : "bg-gray-400")} style={{ width: `${(v / puncak) * 100}%` }} /></span></div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <Kosong judul="Belum ada transaksi dalam 6 bulan terakhir" ikon="ri-line-chart-line" />}
            </Kartu>
          )}

          {r.stok && (
            <Kartu judul="Pergerakan stok terbaru" aksi={<Link href="/stok/riwayat" className={tautanKecil}>Riwayat →</Link>}>
              {r.stok.mutasi.length ? (
                <ul className={daftar}>
                  {r.stok.mutasi.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{m.nama}</p><p className="text-xs text-gray-500">{m.nomor} · {m.gudang} · {tanggal(m.tanggal)}</p></div>
                      <span className={cx("angka shrink-0 text-sm font-semibold", Number(m.qty) > 0 ? "text-emerald-700" : "text-orange-700")}>{Number(m.qty) > 0 ? "+" : ""}{angka(m.qty)} {m.satuan}</span>
                    </li>
                  ))}
                </ul>
              ) : <Kosong judul="Belum ada pergerakan stok" />}
            </Kartu>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <Kartu id="arahan" judul={<span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-ktu-red" aria-hidden />Arahan Manajemen — Bang Heri</span>}>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-gray-700">{r.arahan.teks}</p>
            {punya(u, "arahan.kelola") && (
              <details className="group mt-4">
                <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-primary">Ubah arahan</summary>
                <FormAksi aksi={aksiUbahArahan} className="mt-3">
                  <AreaTeks label="Teks arahan" name="teks" wajib defaultValue={r.arahan.teks} rows={6} />
                  <TombolKirim>Simpan arahan</TombolKirim>
                </FormAksi>
              </details>
            )}
          </Kartu>

          {r.pengadaan && (
            <Kartu judul="Pengadaan">
              <ul className={daftar}>
                <Angka label="Permintaan menunggu persetujuan" nilai={r.pengadaan.prMenunggu} href="/pembelian/pr" />
                <Angka label="Permintaan disetujui, belum jadi PO" nilai={r.pengadaan.prBelumPO} href="/pembelian/pr" />
                <Angka label="PO menunggu terbit" nilai={r.pengadaan.poMenunggu} href="/pembelian/po" />
                <Angka label="PO terbit, belum ada barang datang" nilai={r.pengadaan.poBelumDiterima} href="/pembelian/po" />
                <Angka label="PO ditutup (30 hari)" nilai={r.pengadaan.poDitutup30} />
                <Angka label="Baris selisih penerimaan (PO terbuka)" nilai={r.pengadaan.selisihTerima} tanda />
                <Angka label="Baris selisih faktur (PO terbuka)" nilai={r.pengadaan.selisihFaktur} tanda />
              </ul>
            </Kartu>
          )}

          {(r.stok || r.distribusi) && (
            <Kartu judul="Persediaan & distribusi">
              <ul className={daftar}>
                <Angka label="Barang aktif di katalog" nilai={r.stok?.barangAktif} />
                <Angka label="Posisi stok bersaldo minus" nilai={r.stok?.posisiMinus} href="/stok" tanda />
                <Angka label="Koreksi stok menunggu" nilai={r.stok?.koreksiMenunggu} href="/stok/koreksi" />
                <Angka label="Surat jalan draf" nilai={r.distribusi?.draf} href="/surat-jalan?status=DRAF" />
                <Angka label="Diterima di site (30 hari)" nilai={r.distribusi?.diterima30} href="/surat-jalan?status=DITERIMA" />
                <Angka label="Diterima dengan selisih (30 hari)" nilai={r.distribusi?.selisih30} href="/surat-jalan?status=DITERIMA" tanda />
              </ul>
            </Kartu>
          )}

          {r.karyawan && (
            <Kartu judul="Karyawan" aksi={<Link href="/karyawan" className={tautanKecil}>Daftar →</Link>}>
              <ul className={daftar}>
                <Angka label="Aktif" nilai={r.karyawan.aktif} />
                <Angka label="Aktif dengan akun aplikasi" nilai={r.karyawan.punyaAkun} />
                <Angka label="Aktif, belum ditempatkan di site" nilai={r.karyawan.tanpaSite} tanda />
              </ul>
              {r.karyawan.perSite.length > 0 && (
                <div className="mt-4 border-t border-gray-100 pt-4">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-gray-500">Per site (aktif)</p>
                  <ul className="space-y-1.5">{r.karyawan.perSite.map((s) => <li key={s.site} className="flex justify-between gap-3 text-sm"><span className="truncate text-gray-600">{s.site}</span><span className="angka font-medium">{angka(s.jumlah)}</span></li>)}</ul>
                </div>
              )}
            </Kartu>
          )}

          {r.akun && (
            <Kartu judul="Akun & keamanan" aksi={<Link href="/admin/akun" className={tautanKecil}>Kelola →</Link>}>
              <ul className={daftar}>
                <Angka label="Akun terkunci" nilai={r.akun.terkunci} href="/admin/akun" tanda />
                <Angka label="Admin/Manajemen tanpa MFA" nilai={r.akun.mfaBelum} href="/admin/akun" tanda />
                <Angka label="Wajib ganti password" nilai={r.akun.wajibGanti} />
                <Angka label="Gagal masuk (24 jam)" nilai={r.akun.gagal24j} />
              </ul>
            </Kartu>
          )}

          {audit ? (
            <Kartu judul="Aktivitas sistem" aksi={ke("/admin/audit") && <Link href="/admin/audit" className={tautanKecil}>Jejak audit →</Link>}>
              <DaftarAktivitas data={audit} tampilPelaku />
            </Kartu>
          ) : (
            <Kartu judul="Aktivitas terakhir saya"><DaftarAktivitas data={r.aktivitasSaya} tampilPelaku={false} /></Kartu>
          )}

          {r.stok && (
            <Tertunda kode="Q-INV-4">Label status stok (habis / menipis / waktunya pesan / aman / berlebih) belum ditampilkan karena aturan batasnya belum dikonfirmasi. Angka sisa stok dan batas min/ROP/max tetap terlihat di halaman Sisa Stok.</Tertunda>
          )}
        </div>
      </div>
    </div>
  );
}
