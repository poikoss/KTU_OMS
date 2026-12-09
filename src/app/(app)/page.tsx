import Link from "next/link";
import { muat } from "@/lib/halaman";
import { daftarAudit, dasbor } from "@/lib/services/beranda";
import { JENIS_PERSETUJUAN, adaPenugasan, punya } from "@/lib/izin";
import { sudahAda } from "@/lib/navigasi";
import { angka, tanggal, waktu } from "@/lib/format";
import { Info, Kartu, Kosong, Lencana, Statistik, Tertunda, cx, kelasTombol } from "@/components/ui";
import { AreaTeks, FormAksi, TombolKirim } from "@/components/form";
import { aksiUbahArahan } from "@/app/aksi/umum";
import { labelAksi } from "@/lib/label-aksi";

export const metadata = { title: "Beranda" };

type Audit = { id: string; aksi: string; hasil: string; login_id: string | null; waktu: string };

/** Tautan hanya bila halamannya sudah ada. */
const ke = (href: string) => (sudahAda(href) ? href : undefined);
const tautanKecil = "text-sm font-medium text-gray-500 transition-colors hover:text-primary";
const daftar = "-my-2 divide-y divide-gray-100";
const barisTautan = "flex items-center justify-between gap-3 py-3 transition-colors hover:text-ktu-red";
/** Kolom kartu angka per jumlah kartu (≥1024px). Baris terakhir yang tidak penuh diisi kartu terakhir yang melebar. */
const GRID_STAT: Record<number, string> = {
  1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4",
  5: "lg:grid-cols-3 lg:[&>*:last-child]:col-span-2 xl:grid-cols-5 xl:[&>*:last-child]:col-span-1", 6: "lg:grid-cols-3", 7: "lg:grid-cols-4 lg:[&>*:last-child]:col-span-2", 8: "lg:grid-cols-4",
};
/** Kartu ringkasan: maks. 3 kolom agar baris angka tidak terbungkus; baris terakhir yang tidak penuh diisi kartu terakhir. */
const GRID_RINGKAS: Record<number, string> = {
  2: "", 3: "xl:grid-cols-3 max-xl:[&>*:last-child]:md:col-span-2", 4: "",
  5: "xl:grid-cols-3 max-xl:[&>*:last-child]:md:col-span-2 xl:[&>*:last-child]:col-span-2",
};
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
          <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium text-primary">{labelAksi(a.aksi)}</span><Lencana status={a.hasil} /></div>
          <p className="mt-0.5 truncate text-xs text-gray-500">{waktu(a.waktu)}{tampilPelaku ? ` · ${a.login_id ?? "sistem"}` : ""} · <span className="font-mono text-[11px] text-gray-400">{a.aksi}</span></p>
        </li>
      ))}
    </ol>
  );
}

const SERI = [
  { kunci: "masuk", label: "Stok masuk", warna: "bg-primary" },
  { kunci: "keluar", label: "Stok keluar", warna: "bg-gray-400" },
  { kunci: "sj_kirim", label: "SJ dikirim", warna: "bg-ktu-red" },
  { kunci: "po_terbit", label: "PO terbit", warna: "bg-sky-600" },
] as const;
type Tren = { bulan: string; masuk: number; keluar: number; sj_kirim: number; po_terbit: number };

/** Grafik batang berkelompok per bulan. Angka asli tersedia di tabel tersembunyi untuk pembaca layar. */
function GrafikTren({ tren, puncak }: { tren: Tren[]; puncak: number }) {
  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600" aria-hidden>
        {SERI.map((s) => <li key={s.kunci} className="flex items-center gap-1.5"><span className={cx("h-2.5 w-2.5 rounded-sm", s.warna)} />{s.label}</li>)}
      </ul>
      <div className="flex h-48 items-end gap-2 border-b border-gray-200 sm:gap-4" aria-hidden>
        {tren.map((t) => (
          <div key={t.bulan} className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 sm:gap-1">
            {SERI.map((s) => {
              const v = Number(t[s.kunci]);
              return <span key={s.kunci} title={`${s.label}: ${angka(v)}`} className={cx("block w-full max-w-4 rounded-t-sm", s.warna, v === 0 && "opacity-0")} style={{ height: `${Math.max(v ? 3 : 0, (v / puncak) * 100)}%` }} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 sm:gap-4" aria-hidden>
        {tren.map((t) => <span key={t.bulan} className="flex-1 text-center text-xs text-gray-500">{BULAN[Number(t.bulan.slice(5)) - 1]}</span>)}
      </div>
      <div className="sr-only"><table>
        <caption>Tren 6 bulan: jumlah transaksi/dokumen per bulan</caption>
        <thead><tr><th>Bulan</th>{SERI.map((s) => <th key={s.kunci}>{s.label}</th>)}</tr></thead>
        <tbody>{tren.map((t) => <tr key={t.bulan}><td>{BULAN[Number(t.bulan.slice(5)) - 1]} {t.bulan.slice(0, 4)}</td>{SERI.map((s) => <td key={s.kunci}>{angka(Number(t[s.kunci]))}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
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
    punya(u, "ritase.buat") && { href: "/insentif/ritase/baru", label: "Catat Ritase", ikon: "ri-steering-2-line" },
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
  ].filter(Boolean);
  // Kartu pelengkap hanya mengisi slot yang tersisa (maks. 8), agar akun dengan sedikit bidang tidak melihat baris kosong
  // dan kartu utama pimpinan tidak tergeser. Semua angka tetap dari data yang boleh dilihat akun ini.
  const pelengkap = [
    r.insentif && <Statistik key="rit-bulan" label="Rit bulan ini" nilai={angka(r.insentif.ritBulan)} ikon="ri-calendar-check-line"
      catatan={`${angka(r.insentif.catatanBulan)} catatan · ${angka(r.insentif.driverBulan)} driver`} href="/insentif" />,
    r.insentif && <Statistik key="rit-hari" label="Rit hari ini" nilai={angka(r.insentif.ritHariIni)} ikon="ri-steering-2-line"
      catatan={`${angka(r.insentif.catatanHariIni)} catatan${punya(u, "ritase.buat") ? ` · ${angka(r.insentif.dicatatSayaHariIni)} oleh Anda` : ""}`} href="/insentif" />,
    r.insentif && <Statistik key="kor-rit" label="Koreksi ritase menunggu" nilai={angka(r.insentif.koreksiMenunggu)} ikon="ri-edit-box-line"
      catatan={r.insentif.periode ? `periode ${r.insentif.periode.kode}${r.insentif.periode.ditutup ? " (ditutup)" : ""}` : "belum ada periode untuk hari ini"} href="/insentif" />,
    r.karyawan && <Statistik key="kry-akun" label="Karyawan tanpa akun" nilai={angka(r.karyawan.aktif - r.karyawan.punyaAkun)} ikon="ri-user-unfollow-line"
      catatan="aktif, belum punya akun aplikasi" href="/karyawan" />,
    r.karyawan && <Statistik key="kry-site" label="Belum ditempatkan" nilai={angka(r.karyawan.tanpaSite)} ikon="ri-map-pin-line"
      catatan="karyawan aktif tanpa site" href="/karyawan" />,
  ].filter(Boolean);
  const statSemua = [...stat, ...pelengkap].slice(0, 8);

  const adaAntrean = r.ajuan.length > 0 || adaPenugasan(u) || !!r.kirimanMasuk || !!r.drafSJSaya;
  const ringkas = [
    r.pengadaan && (
      <Kartu key="pengadaan" className="h-full" judul="Pengadaan" aksi={ke("/pembelian/po") && <Link href="/pembelian/po" className={tautanKecil}>PO →</Link>}>
        <ul className={daftar}>
          <Angka label="Permintaan menunggu persetujuan" nilai={r.pengadaan.prMenunggu} href="/pembelian/pr?status=DIAJUKAN" />
          <Angka label="Permintaan disetujui, belum jadi PO" nilai={r.pengadaan.prBelumPO} href="/pembelian/pr?status=DISETUJUI" />
          <Angka label="PO menunggu terbit" nilai={r.pengadaan.poMenunggu} href="/pembelian/po?status=DIAJUKAN" />
          <Angka label="PO terbit, belum ada barang datang" nilai={r.pengadaan.poBelumDiterima} href="/pembelian/po?status=TERBIT" />
          <Angka label="PO ditutup (30 hari)" nilai={r.pengadaan.poDitutup30} />
          <Angka label="Baris selisih penerimaan (PO terbuka)" nilai={r.pengadaan.selisihTerima} tanda />
          <Angka label="Baris selisih faktur (PO terbuka)" nilai={r.pengadaan.selisihFaktur} tanda />
        </ul>
      </Kartu>
    ),
    (r.stok || r.distribusi) && (
      <Kartu key="persediaan" className="h-full" judul="Persediaan & distribusi" aksi={r.stok && <Link href="/stok" className={tautanKecil}>Stok →</Link>}>
        <ul className={daftar}>
          <Angka label="Barang aktif di katalog" nilai={r.stok?.barangAktif} />
          <Angka label="Posisi stok bersaldo minus" nilai={r.stok?.posisiMinus} href="/stok" tanda />
          <Angka label="Koreksi stok menunggu" nilai={r.stok?.koreksiMenunggu} href="/stok/koreksi?status=DIAJUKAN" />
          <Angka label="Surat jalan draf" nilai={r.distribusi?.draf} href="/surat-jalan?status=DRAF" />
          <Angka label="Diterima di site (30 hari)" nilai={r.distribusi?.diterima30} href="/surat-jalan?status=DITERIMA" />
          <Angka label="Diterima dengan selisih (30 hari)" nilai={r.distribusi?.selisih30} href="/surat-jalan?status=DITERIMA" tanda />
        </ul>
      </Kartu>
    ),
    r.karyawan && (
      <Kartu key="karyawan" className="h-full" judul="Karyawan" aksi={<Link href="/karyawan" className={tautanKecil}>Daftar →</Link>}>
        <ul className={daftar}>
          <Angka label="Aktif" nilai={r.karyawan.aktif} />
          <Angka label="Aktif dengan akun aplikasi" nilai={r.karyawan.punyaAkun} />
          <Angka label="Aktif, belum ditempatkan di site" nilai={r.karyawan.tanpaSite} tanda />
        </ul>
        {r.karyawan.perSite.length > 0 && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-gray-500">Per site (aktif)</p>
            <ul className="space-y-2">
              {r.karyawan.perSite.map((s) => (
                <li key={s.site} className="text-sm">
                  <div className="flex justify-between gap-3"><span className="truncate text-gray-600">{s.site}</span><span className="angka font-medium">{angka(s.jumlah)}</span></div>
                  <span className="mt-1 block h-1 rounded-full bg-gray-100"><span className="block h-1 rounded-full bg-primary" style={{ width: `${(s.jumlah / Math.max(1, r.karyawan!.aktif)) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Kartu>
    ),
    r.insentif && (
      <Kartu key="insentif" className="h-full" judul="Insentif driver" aksi={<Link href="/insentif" className={tautanKecil}>Ritase →</Link>}>
        <div className="mb-3 rounded-xl bg-gray-50 px-4 py-3 text-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Periode hari ini</p>
          {r.insentif.periode ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 font-medium text-primary">
              {ke(`/insentif/periode/${r.insentif.periode.id}`) ? <Link href={`/insentif/periode/${r.insentif.periode.id}`} className="hover:text-ktu-red">{r.insentif.periode.kode}</Link> : r.insentif.periode.kode}
              <span className="text-xs font-normal text-gray-500">{tanggal(r.insentif.periode.mulai)} – {tanggal(r.insentif.periode.selesai)}</span>
              {r.insentif.periode.ditutup && <Lencana status="DITUTUP" label="Ditutup" />}
            </p>
          ) : <p className="mt-1 text-gray-600">Belum ada periode yang mencakup hari ini.</p>}
        </div>
        <ul className={daftar}>
          <Angka label="Rit bulan ini (catatan berlaku)" nilai={r.insentif.ritBulan} />
          <Angka label="Catatan ritase bulan ini" nilai={r.insentif.catatanBulan} href="/insentif" />
          <Angka label="Driver tercatat bulan ini" nilai={r.insentif.driverBulan} />
          <Angka label="Catatan tanpa driver (bulan ini)" nilai={r.insentif.tanpaDriverBulan} tanda />
          <Angka label="Koreksi ritase menunggu" nilai={r.insentif.koreksiMenunggu} href="/insentif" tanda />
        </ul>
        <p className="mt-4 flex gap-2 text-xs text-gray-500"><i className="ri-information-line" aria-hidden />Nilai insentif belum dihitung sampai aturan KTU dikonfirmasi (Q-INC).</p>
      </Kartu>
    ),
    r.akun && (
      <Kartu key="akun" className="h-full" judul="Akun & keamanan" aksi={<Link href="/admin/akun" className={tautanKecil}>Kelola →</Link>}>
        <ul className={daftar}>
          <Angka label="Akun terkunci" nilai={r.akun.terkunci} href="/admin/akun?status=TERKUNCI" tanda />
          <Angka label="Admin/Manajemen tanpa MFA" nilai={r.akun.mfaBelum} href="/admin/akun" tanda />
          <Angka label="Wajib ganti password" nilai={r.akun.wajibGanti} />
          <Angka label="Gagal masuk (24 jam)" nilai={r.akun.gagal24j} />
        </ul>
      </Kartu>
    ),
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      {sp.pesan === "password" && <Info nada="baik">Password berhasil diganti.</Info>}

      {/* Kepala ringkas: sapaan kecil + aksi cepat, bukan spanduk besar. */}
      <section className="animate-masuk flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-md sm:p-6 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">{tanggal(new Date())} · {u.peran === "ADMIN" ? "Admin" : u.peran === "MANAJEMEN" ? "Manajemen" : "Karyawan"}</p>
          <h1 className="mt-1 text-2xl font-bold text-primary">{sapa}, {u.nama.split(" ")[0]}.</h1>
          <p className="mt-1 text-sm text-gray-600">
            {u.peran === "ADMIN" ? "Gambaran seluruh operasional, akun, dan aktivitas sistem. Anda tetap tidak bisa menyetujui dokumen buatan sendiri." :
              u.peran === "MANAJEMEN" ? "Ringkasan operasional, tren, dan dokumen yang menunggu keputusan Anda." : "Pekerjaan Anda, status pengajuan, dan akses cepat ke modul yang diizinkan."}
          </p>
        </div>
        {tugas.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap 2xl:shrink-0 2xl:justify-end">
            {tugas.map((t, i) => (
              <Link key={t.href} href={t.href} className={cx(kelasTombol(i === 0 ? "utama" : "halus"), "min-h-10 min-w-0 justify-start px-4 py-2 text-left leading-tight max-sm:whitespace-normal sm:justify-center")}>
                <i className={cx(t.ikon, "shrink-0 text-base", i === 0 ? "" : "text-gray-500")} aria-hidden /><span className="min-w-0 break-words">{t.label}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {r.perhatian.length > 0 && (
        <section aria-labelledby="judul-perhatian" className="rounded-2xl border border-ktu-red-100 bg-ktu-red-50/60 px-5 py-4">
          <h2 id="judul-perhatian" className="flex items-center gap-2 text-sm font-semibold text-ktu-red-800"><i className="ri-error-warning-line" aria-hidden />Perlu perhatian</h2>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5">
            {r.perhatian.map((p) => {
              const isi = <><span className="angka mr-1 font-semibold text-ktu-red">{angka(p.jumlah)}</span>{p.teks}</>;
              return <li key={p.kode} className="text-sm text-gray-800">{p.href && sudahAda(p.href) ? <Link href={p.href} className="hover:underline">{isi}</Link> : isi}</li>;
            })}
          </ul>
        </section>
      )}

      {statSemua.length > 0 && <div className={cx("grid grid-cols-2 gap-3 sm:gap-4 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2", GRID_STAT[statSemua.length])}>{statSemua}</div>}

      {/* Baris 1: antrean kerja + arahan manajemen */}
      <div className="grid gap-5 lg:grid-cols-3">
        {adaAntrean ? (
          <section aria-labelledby="judul-antrean" className="min-w-0 rounded-2xl bg-white shadow-md lg:col-span-2">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 sm:px-6">
              <h2 id="judul-antrean" className="text-lg font-semibold">Antrean kerja</h2>
              {adaPenugasan(u) && <Link href="/persetujuan" className={tautanKecil}>Semua persetujuan →</Link>}
            </header>
            <div className="divide-y divide-gray-100">
              {(r.ajuan.length > 0 || adaPenugasan(u)) && (
                <div className="px-5 py-4 sm:px-6">
                  <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Perlu keputusan <span className="angka rounded-full bg-gray-100 px-2 py-0.5 text-gray-700">{angka(bisaDiputus.length)}</span></h3>
                  {r.ajuan.length ? (
                    <ul className="divide-y divide-gray-100">
                      {r.ajuan.slice(0, 5).map((a) => (
                        <li key={a.id}>
                          <Link href={a.href} className={barisTautan}>
                            <div className="min-w-0"><p className="truncate font-medium">{a.judul}</p><p className="text-xs text-gray-500">{a.nomor} · oleh {a.pembuat} · {waktu(a.waktu)}</p></div>
                            {a.bolehPutus ? <span className="shrink-0"><Lencana status="DIAJUKAN" label="Perlu keputusan" /></span> : <span className="shrink-0 text-xs text-gray-400">{a.alasan?.includes("sendiri") ? "buatan Anda" : "bukan kewenangan Anda"}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="py-2 text-sm text-gray-500">Tidak ada dokumen yang menunggu keputusan.</p>}
                </div>
              )}
              {(r.kirimanMasuk || r.drafSJSaya) && (
                <div className="px-5 py-4 sm:px-6">
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Pekerjaan saya</h3>
                  {r.kirimanMasuk?.length || r.drafSJSaya?.length ? (
                    <ul className="divide-y divide-gray-100">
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
                  ) : <p className="py-2 text-sm text-gray-500">Tidak ada kiriman yang perlu Anda konfirmasi atau kirim.</p>}
                </div>
              )}
              <div className="px-5 py-4 sm:px-6">
                <h3 className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Pengajuan saya <span className="font-normal normal-case tracking-normal">menunggu &amp; diputus 14 hari terakhir</span></h3>
                {r.ajuanSaya.length ? (
                  <ul className="divide-y divide-gray-100">
                    {r.ajuanSaya.map((a) => (
                      <li key={a.jenis + a.nomor}><Link href={a.href} className={barisTautan}>
                        <div className="min-w-0"><p className="truncate font-medium">{a.judul} {a.nomor}</p>
                          <p className="text-xs text-gray-500">{JENIS_PERSETUJUAN[a.jenis]} · diajukan {waktu(a.waktu)}{a.diputus_pada ? ` · diputus ${waktu(a.diputus_pada)}` : ""}</p></div>
                        <span className="shrink-0"><Lencana status={a.status} /></span></Link></li>
                    ))}
                  </ul>
                ) : <p className="py-2 text-sm text-gray-500">Anda belum punya pengajuan yang menunggu atau baru diputus.</p>}
              </div>
            </div>
          </section>
        ) : null}

        <Kartu id="arahan" className={cx("h-full min-w-0", !adaAntrean && "lg:col-span-3")}
          judul={<span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-ktu-red" aria-hidden />Arahan Manajemen — Bang Heri</span>}>
          <blockquote className="border-l-2 border-ktu-red pl-4 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">{r.arahan.teks}</blockquote>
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
      </div>

      {/* Baris 2: tren + kiriman di jalan */}
      {(r.tren !== undefined || (r.distribusi && r.distribusi.diJalan.length > 0)) && (
        <div className="grid gap-5 lg:grid-cols-3">
          {r.tren !== undefined && (
            <Kartu className={cx("h-full min-w-0", !(r.distribusi && r.distribusi.diJalan.length > 0) ? "lg:col-span-3" : "lg:col-span-2")}
              judul="Tren 6 bulan" aksi={<span className="text-xs text-gray-500">jumlah transaksi/dokumen per bulan, bukan unit</span>}>
              {tren ? <GrafikTren tren={tren} puncak={puncak} /> : <Kosong judul="Belum ada transaksi dalam 6 bulan terakhir" ikon="ri-line-chart-line" />}
            </Kartu>
          )}
          {r.distribusi && r.distribusi.diJalan.length > 0 && (
            <Kartu className={cx("h-full min-w-0", r.tren === undefined && "lg:col-span-3")} judul="Kiriman dalam perjalanan" aksi={<Link href="/surat-jalan?status=DIKIRIM" className={tautanKecil}>Semua →</Link>}>
              <ul className={daftar}>
                {r.distribusi.diJalan.map((s) => (
                  <li key={s.id}><Link href={`/surat-jalan/${s.id}`} className={barisTautan}>
                    <div className="min-w-0"><p className="font-medium">{s.nomor}</p><p className="truncate text-xs text-gray-500">{s.gudang_asal} → {s.site_tujuan} · dikirim {waktu(s.dikirim_pada)}</p></div>
                    <span className="angka shrink-0 text-sm text-gray-600">{s.umur_hari === 0 ? "hari ini" : `${angka(s.umur_hari)} hari`}</span></Link></li>
                ))}
              </ul>
            </Kartu>
          )}
        </div>
      )}

      {/* Baris 3–4: ringkasan per bidang, lalu daftar (pergerakan stok / ritase / aktivitas). Satu kartu ringkasan dipasangkan
          dengan daftar pertama agar tidak melebar penuh dengan angka jauh di kanan. */}
      {(() => {
        const bawah = [
          r.stok && <div key="stok" className="min-w-0">{<Kartu className="h-full min-w-0" judul="Pergerakan stok terbaru" aksi={<Link href="/stok/riwayat" className={tautanKecil}>Riwayat →</Link>}>
            {r.stok.mutasi.length ? (
              <ul className={daftar}>
                {r.stok.mutasi.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm", Number(m.qty) > 0 ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700")} aria-hidden>
                        <i className={Number(m.qty) > 0 ? "ri-arrow-down-line" : "ri-arrow-up-line"} />
                      </span>
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{m.nama}</p><p className="truncate text-xs text-gray-500">{m.nomor} · {m.gudang} · {tanggal(m.tanggal)}</p></div>
                    </div>
                    <span className={cx("angka shrink-0 text-sm font-semibold", Number(m.qty) > 0 ? "text-emerald-700" : "text-orange-700")}>{Number(m.qty) > 0 ? "+" : ""}{angka(m.qty)} {m.satuan}</span>
                  </li>
                ))}
              </ul>
            ) : <Kosong judul="Belum ada pergerakan stok" />}
          </Kartu>}</div>,
          !r.stok && r.insentif && <div key="ritase" className="min-w-0">{<Kartu className="h-full min-w-0" judul="Ritase terbaru" aksi={<Link href="/insentif" className={tautanKecil}>Semua →</Link>}>
            {r.insentif.terbaru.length ? (
              <ul className={daftar}>
                {r.insentif.terbaru.map((t) => (
                  <li key={t.id}><Link href={`/insentif/ritase/${t.id}`} className={barisTautan}>
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{t.driver ?? "Driver belum diisi"} · {t.unit}</p>
                      <p className="truncate text-xs text-gray-500">{t.site} · {tanggal(t.tanggal)}</p></div>
                    <span className="flex shrink-0 items-center gap-2"><span className="angka text-sm font-semibold">{angka(t.jumlah_rit)} rit</span>
                      {t.status_ritase !== "BERLAKU" && <Lencana status={t.status_ritase} />}</span></Link></li>
                ))}
              </ul>
            ) : <Kosong judul="Belum ada ritase tercatat" ikon="ri-steering-2-line" />}
          </Kartu>}</div>,
          <div key="aktivitas" className="min-w-0">{audit ? (
          <Kartu className="h-full min-w-0" judul="Aktivitas sistem" aksi={ke("/admin/audit") && <Link href="/admin/audit" className={tautanKecil}>Jejak audit →</Link>}>
            <DaftarAktivitas data={audit} tampilPelaku />
          </Kartu>
        ) : (
          <Kartu className="h-full min-w-0" judul="Aktivitas terakhir saya"><DaftarAktivitas data={r.aktivitasSaya} tampilPelaku={false} /></Kartu>
        )}</div>,
        ].filter(Boolean);
        const pasang = ringkas.length === 1;
        const sisa = pasang ? bawah.slice(1) : bawah;
        return (
          <>
            {pasang ? <div className="grid gap-5 lg:grid-cols-2">{ringkas[0]}{bawah[0]}</div>
              : ringkas.length > 1 && (
                <div className={cx("grid gap-5 md:grid-cols-2", GRID_RINGKAS[ringkas.length] ?? "xl:grid-cols-3")}>{ringkas}</div>
              )}
            {sisa.length > 0 && <div className={cx("grid gap-5", sisa.length > 1 && "lg:grid-cols-2")}>{sisa}</div>}
          </>
        );
      })()}

      {r.stok && (
        <Tertunda kode="Q-INV-4">Label status stok (habis / menipis / waktunya pesan / aman / berlebih) belum ditampilkan karena aturan batasnya belum dikonfirmasi. Angka sisa stok dan batas min/ROP/max tetap terlihat di halaman Sisa Stok.</Tertunda>
      )}
    </div>
  );
}
