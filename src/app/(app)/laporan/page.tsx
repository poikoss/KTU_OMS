import Link from "next/link";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { muat } from "@/lib/halaman";
import { punya } from "@/lib/izin";
import { Salah } from "@/lib/galat";
import { hariIni, tanggal } from "@/lib/format";
import { JENIS_LAPORAN, laporanTersedia } from "@/lib/services/laporan";
import { dasborLaporan, pilihanSaringan, type AngkaPeriode, type DasborLaporan, type Ember } from "@/lib/services/analitik";
import {
  bacaSaringan, emberTidakGenap, hitungPerubahan, kelengkapanData, labelEmber, labelEmberPanjang, periodeBawaan,
  type Kelengkapan, type Rentang, type SaringanLaporan, type Satuan,
} from "@/lib/periode-laporan";
import { Info, JudulHalaman, Kartu, Kosong, cx, labelStatus } from "@/components/ui";
import { Saring, SaringPilih, SaringTanggal } from "@/components/saring";
import { GrafikBatang, GrafikGaris, GrafikKolom, type BarisBatang, type Titik } from "@/components/grafik";
import { formatNilai, type Format } from "@/lib/format-grafik";

export const metadata = { title: "Dashboard Laporan" };
type SP = Record<string, string | undefined>;
type Sumber = "stok" | "pr" | "po" | "sj" | "rit" | null;

const NAMA_SATUAN: Record<Satuan, string> = { day: "hari", week: "minggu", month: "bulan" };

// ----------------------------------------------------------------------------- definisi metrik
// Satu daftar dipakai untuk kartu KPI dan tabel perbandingan, jadi label, definisi, dan rumusnya selalu sama.
/** ket = definisi lengkap (tabel perbandingan); ringkas = keterangan pendek dan seragam di kartu KPI. */
interface Metrik { kunci: string; label: string; ringkas: string; ket: string; format: Format; sumber: Sumber; nilai: (a: AngkaPeriode) => number | null | undefined }
const rasio = (a: number | undefined, b: number | undefined, kali = 1) => (a === undefined || b === undefined ? undefined : b > 0 ? (a / b) * kali : null);
const METRIK: Metrik[] = [
  { kunci: "stokMasuk", label: "Pergerakan stok masuk", ringkas: "baris barang, bukan unit", ket: "baris barang masuk (bukan unit)", format: "angka", sumber: "stok", nilai: (a) => a.stokMasuk },
  { kunci: "stokKeluar", label: "Pergerakan stok keluar", ringkas: "baris barang, bukan unit", ket: "baris barang keluar (bukan unit)", format: "angka", sumber: "stok", nilai: (a) => a.stokKeluar },
  { kunci: "prDibuat", label: "Permintaan barang (PR)", ringkas: "PR bertanggal dalam periode", ket: "PR bertanggal dalam periode", format: "angka", sumber: "pr", nilai: (a) => a.prDibuat },
  { kunci: "poTerbit", label: "PO terbit", ringkas: "PO disetujui dalam periode", ket: "disetujui terbit dalam periode", format: "angka", sumber: "po", nilai: (a) => a.poTerbit },
  { kunci: "nilaiPembelian", label: "Nilai pembelian", ringkas: "subtotal PO terbit, sebelum PPN", ket: "subtotal baris PO terbit, sebelum PPN & biaya; tanpa PO dibatalkan", format: "rupiah", sumber: "po", nilai: (a) => a.nilaiPembelian },
  { kunci: "medianPrKePo", label: "Median PR → PO terbit", ringkas: "tanggal PR → PO disetujui", ket: "dari tanggal PR ke tanggal PO disetujui", format: "hari", sumber: "po", nilai: (a) => a.medianPrKePo },
  { kunci: "medianPoKeTerima", label: "Median PO terbit → barang datang", ringkas: "PO terbit → penerimaan pertama", ket: "sampai penerimaan pertama", format: "hari", sumber: "po", nilai: (a) => a.medianPoKeTerima },
  { kunci: "sjDikirim", label: "Surat jalan dikirim", ringkas: "menurut waktu kirim", ket: "menurut waktu kirim", format: "angka", sumber: "sj", nilai: (a) => a.sjDikirim },
  { kunci: "sjDiterima", label: "Surat jalan diterima", ringkas: "menurut waktu terima di site", ket: "menurut waktu terima di site", format: "angka", sumber: "sj", nilai: (a) => a.sjDiterima },
  { kunci: "sjTepat", label: "Diterima tanpa selisih", ringkas: "jumlah terima = jumlah kirim", ket: "porsi SJ diterima yang jumlah terimanya sama dengan kirim", format: "persen", sumber: "sj", nilai: (a) => rasio(a.sjDiterimaTanpaSelisih, a.sjDiterima, 100) },
  { kunci: "medianJamKirim", label: "Median waktu kirim → terima", ringkas: "SJ diterima dalam periode", ket: "untuk SJ yang diterima dalam periode", format: "jam", sumber: "sj", nilai: (a) => a.medianJamKirim },
  { kunci: "rit", label: "Rit tercatat", ringkas: "bukan dasar insentif", ket: "catatan berlaku; bukan dasar insentif", format: "angka", sumber: "rit", nilai: (a) => a.rit },
  { kunci: "ritPerCatatan", label: "Rata-rata rit per catatan", ringkas: "per driver per hari", ket: "jumlah rit ÷ catatan ritase (satu driver, satu hari)", format: "angka", sumber: "rit", nilai: (a) => rasio(a.rit, a.catatanRit) },
  { kunci: "driverRit", label: "Driver tercatat", ringkas: "driver dengan catatan ritase", ket: "driver berbeda yang punya catatan ritase", format: "angka", sumber: "rit", nilai: (a) => a.driverRit },
  { kunci: "karyawanMasuk", label: "Karyawan masuk", ringkas: "menurut tanggal masuk", ket: "menurut tanggal masuk karyawan", format: "angka", sumber: null, nilai: (a) => a.karyawanMasuk },
];
const metrik = (k: string) => METRIK.find((m) => m.kunci === k)!;

/** Nilai pembanding: tidak tersedia (null) bila periode pembanding seluruhnya sebelum ada catatan di sistem. */
function nilaiBanding(m: Metrik, d: DasborLaporan): { v: number | null | undefined; lengkap: Kelengkapan } {
  if (!d.angkaBanding || !d.banding) return { v: undefined, lengkap: "tidak" };
  const lengkap = m.sumber ? kelengkapanData(d.awal[m.sumber], d.banding) : "penuh";
  return { v: lengkap === "tidak" ? null : m.nilai(d.angkaBanding), lengkap };
}

/** ringkas: teks pendek untuk kartu KPI (penjelasan tanda * cukup sekali di kotak info atas); tabel memakai teks lengkap. */
function TeksPerubahan({ kini, dulu, format, lengkap, ringkas = false }: { kini: number | null | undefined; dulu: number | null | undefined; format: Format; lengkap: Kelengkapan; ringkas?: boolean }) {
  if (dulu === undefined) return null;
  if (dulu === null) return <span className="text-gray-400">{ringkas ? "tanpa pembanding" : lengkap === "tidak" ? "pembanding belum punya catatan" : "pembanding tidak tersedia"}</span>;
  // Pembanding yang sebagian periodenya belum punya catatan tidak sebanding: perubahan tidak dihitung (hindari persen menyesatkan).
  if (lengkap === "sebagian") return <span className="text-gray-400">{ringkas ? "tidak dibandingkan" : "tidak dibandingkan: data pembanding belum lengkap"}<sup>*</sup></span>;
  const p = hitungPerubahan(kini ?? null, dulu);
  if (p.jenis === "tidak-ada") return <span className="text-gray-400">tidak dapat dibandingkan</span>;
  if (p.jenis === "sama") return <span className="text-gray-500">tidak berubah</span>;
  const naik = p.selisih > 0;
  const selisih = `${naik ? "+" : "−"}${formatNilai(Math.abs(p.selisih), format === "persen" ? "angka" : format)}${format === "persen" ? " poin" : ""}`;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 text-gray-600">
      <i className={naik ? "ri-arrow-up-line" : "ri-arrow-down-line"} aria-hidden />
      <span className="sr-only">{naik ? "naik" : "turun"}</span>
      {p.jenis === "baru" || format === "persen" ? selisih : `${naik ? "+" : "−"}${formatNilai(Math.abs(p.persen), "persen")} (${selisih})`}
      {p.jenis === "baru" && <span className="text-gray-400">(pembanding 0)</span>}
    </span>
  );
}

/** Nominal dianggap panjang bila tidak muat nyaman di kartu setengah lebar ponsel (mis. "Rp 259.939.221"). */
const PANJANG = 9;

/** Kartu angka KPI. Kartu adalah container query agar angka besar bisa menyesuaikan lebar kartu (lihat .angka-pas). */
function KartuAngka({ label, nilai, ket, lebar, children }: { label: string; nilai: string; ket: string; lebar?: boolean; children?: ReactNode }) {
  return (
    <div className={cx("@container flex h-full min-w-0 flex-col rounded-2xl bg-white p-4 shadow-md sm:p-5", lebar && "@max-lg/kpi:col-span-2")}>
      {/* Di kartu sempit (ponsel) label disediakan 2 baris agar angka kartu yang bersebelahan tetap sejajar. */}
      <p className="text-sm leading-snug text-gray-500 @max-[12rem]:min-h-[2lh]">{label}</p>
      <p className="angka angka-pas mt-1 text-2xl font-bold text-primary [--ukuran-angka:var(--text-2xl)] sm:text-3xl sm:[--ukuran-angka:var(--text-3xl)]" style={{ "--n-angka": nilai.length } as CSSProperties}>{nilai}</p>
      <p className="mt-1 text-xs leading-snug text-gray-500">{ket}</p>
      {children && <p className="mt-auto pt-3 text-xs leading-snug">{children}</p>}
    </div>
  );
}

function KPI({ m, d, lebar }: { m: Metrik; d: DasborLaporan; lebar?: boolean }) {
  const kini = m.nilai(d.angka);
  if (kini === undefined) return null;
  const b = nilaiBanding(m, d);
  return (
    <KartuAngka label={m.label} nilai={formatNilai(kini, m.format)} ket={m.ringkas} lebar={lebar}>
      {d.banding && <TeksPerubahan kini={kini} dulu={b.v} format={m.format} lengkap={b.lengkap} ringkas />}
    </KartuAngka>
  );
}

/**
 * Grid kartu KPI. Jumlah kolom mengikuti lebar area isi (bukan lebar layar, karena sidebar ikut memakan ruang):
 * 2 kolom, lalu 4 kolom bila area ≥ 48rem. Di area sempit (ponsel) kartu bernominal panjang memakai satu baris penuh,
 * dan kartu terakhir ikut melebar bila barisnya tersisa satu.
 */
function GridKPI({ kartu }: { kartu: { kunci: string; nilai: string; isi: (lebar: boolean) => ReactNode }[] }) {
  if (!kartu.length) return null;
  const panjang = kartu.map((k) => k.nilai.length > PANJANG);
  const slot = kartu.length + panjang.filter(Boolean).length;
  return (
    <div className="@container/kpi">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 @3xl/kpi:grid-cols-4">
        {kartu.map((k, i) => <Fragment key={k.kunci}>{k.isi(panjang[i] || (i === kartu.length - 1 && slot % 2 === 1))}</Fragment>)}
      </div>
    </div>
  );
}

function Bagian({ id, judul, sub, children }: { id: string; judul: string; sub: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-judul`} className="scroll-mt-24 space-y-4">
      <div>
        <h2 id={`${id}-judul`} className="text-xl font-bold text-primary">{judul}</h2>
        <p className="mt-0.5 text-sm text-gray-600">{sub}</p>
      </div>
      {children}
    </section>
  );
}

function KartuGrafik({ judul, sub, children, className }: { judul: string; sub: string; children: ReactNode; className?: string }) {
  return (
    <Kartu className={cx("h-full min-w-0", className)} judul={<span className="block"><span className="block">{judul}</span><span className="mt-0.5 block text-xs font-normal text-gray-500">{sub}</span></span>}>
      {children}
    </Kartu>
  );
}

const KosongGrafik = ({ judul, teks }: { judul: string; teks: string }) => <Kosong judul={judul} teks={teks} ikon="ri-bar-chart-2-line" />;
const adaNilai = (t: Titik[]) => t.some((x) => Object.values(x.nilai).some((v) => (v ?? 0) !== 0));

function keTitik(e: Ember[], satuan: Satuan, r: Rentang, kunci: Record<string, (x: Ember) => number>): Titik[] {
  return e.map((x) => ({ label: labelEmber(x.awal, satuan), labelPanjang: labelEmberPanjang(x.awal, satuan, r),
    nilai: Object.fromEntries(Object.entries(kunci).map(([k, f]) => [k, f(x)])) }));
}
const num = (k: string) => (x: Ember) => Number(x[k] ?? 0);
const keBatang = (rows: { label: string; [k: string]: string | number | null }[] | undefined, kunci: string[], status = false): BarisBatang[] =>
  (rows ?? []).map((r) => ({ label: status ? labelStatus(String(r.label)) : String(r.label), nilai: Object.fromEntries(kunci.map((k) => [k, Number(r[k] ?? 0)])) }));
/** Maksimal 7 kategori + "Lainnya", agar label tidak bertumpuk. */
function ringkasKategori(b: BarisBatang[], kunci: string): BarisBatang[] {
  if (b.length <= 8) return b;
  const lain = b.slice(7).reduce((a, x) => a + (x.nilai[kunci] ?? 0), 0);
  return [...b.slice(0, 7), { label: `Lainnya (${b.length - 7} kategori)`, nilai: { [kunci]: lain } }];
}

// ----------------------------------------------------------------------------- saringan
function urlDengan(sp: SP, ubah: SP) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...ubah })) if (v && ["dari", "sampai", "site", "gudang", "kategori", "banding"].includes(k)) q.set(k, v);
  const s = q.toString();
  return `/laporan${s ? `?${s}` : ""}`;
}
function preset(hari: string) {
  const [y, m] = hari.split("-").map(Number);
  const awal = (mundur: number) => new Date(Date.UTC(y, m - 1 - mundur, 1)).toISOString().slice(0, 10);
  return [
    { label: "Bulan ini", dari: awal(0) }, { label: "3 bulan", dari: awal(2) },
    { label: "6 bulan", dari: awal(5) }, { label: "12 bulan", dari: awal(11) },
  ].map((p) => ({ ...p, sampai: hari }));
}

export default async function DashboardLaporan({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const hari = hariIni();
  const { u, d: muatan } = await muat("laporan.lihat", async (k) => {
    let f: SaringanLaporan | null = null, galat: string | null = null, d: DasborLaporan | null = null;
    try { f = bacaSaringan(sp, hari); d = await dasborLaporan(k, f); } catch (e) { if (e instanceof Salah) galat = e.message; else throw e; }
    return { f, galat, d, pilihan: await pilihanSaringan(k) };
  });
  const { f, galat, d, pilihan } = muatan;
  const rinci = laporanTersedia(u);
  const bawaan = periodeBawaan(hari);
  const nama = (daftar: { id: string; nama: string }[], id: string | null) => daftar.find((x) => x.id === id)?.nama ?? "(tidak dikenal)";

  const aktif: { label: string; berlaku: string; hapus: string }[] = [];
  if (f?.site) aktif.push({ label: `Site: ${nama(pilihan.site, f.site)}`, berlaku: "stok (gudang di site), PR, PO & SJ (tujuan), karyawan, ritase", hapus: urlDengan(sp, { site: undefined }) });
  if (f?.gudang) aktif.push({ label: `Gudang: ${nama(pilihan.gudang, f.gudang)}`, berlaku: "stok, PO (gudang tujuan), SJ (gudang asal); tidak berlaku untuk PR, karyawan, ritase", hapus: urlDengan(sp, { gudang: undefined }) });
  if (f?.kategori) aktif.push({ label: `Kategori: ${nama(pilihan.kategori, f.kategori)}`, berlaku: "stok, dokumen PR/PO/SJ yang memuat barang kategori ini, nilai pembelian (baris kategori ini saja)", hapus: urlDengan(sp, { kategori: undefined }) });
  const diubah = !!(sp.dari || sp.sampai || sp.site || sp.gudang || sp.kategori || sp.banding);

  return (
    <div className="space-y-8">
      <JudulHalaman judul="Dashboard Laporan" sub="Pusat grafik KTU-OMS. Semua angka dihitung langsung dari database dan disaring sesuai akses Anda; halaman lain hanya menampilkan angka & tabel." />

      {/* Saringan: satu baris di atas semua grafik; berlaku untuk seluruh isi halaman. */}
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-500">Rentang cepat:</span>
          {preset(hari).map((p) => {
            const dipilih = f?.dari === p.dari && f?.sampai === p.sampai;
            return <Link key={p.label} href={urlDengan(sp, { dari: p.dari, sampai: p.sampai })} aria-current={dipilih ? "true" : undefined}
              className={cx("rounded-full px-3 py-1 font-medium transition-colors", dipilih ? "bg-primary text-white" : "bg-white text-gray-600 shadow-sm hover:text-primary")}>{p.label}</Link>;
          })}
        </div>
        <Saring aksi="/laporan">
          <SaringTanggal name="dari" label="Dari tanggal" nilai={sp.dari ?? f?.dari ?? bawaan.dari} />
          <SaringTanggal name="sampai" label="Sampai tanggal" nilai={sp.sampai ?? f?.sampai ?? bawaan.sampai} />
          <SaringPilih name="site" label="Site" nilai={sp.site} semua="Semua site" opsi={pilihan.site.map((s) => ({ nilai: s.id, label: s.nama }))} />
          {pilihan.gudang.length > 0 && <SaringPilih name="gudang" label="Gudang" nilai={sp.gudang} semua="Semua gudang" opsi={pilihan.gudang.map((g) => ({ nilai: g.id, label: g.nama }))} />}
          <SaringPilih name="kategori" label="Kategori barang" nilai={sp.kategori} semua="Semua kategori" opsi={pilihan.kategori.map((x) => ({ nilai: x.id, label: x.nama }))} />
          <SaringPilih name="banding" label="Bandingkan dengan" nilai={sp.banding === "sebelumnya" ? undefined : sp.banding} semua="Periode sebelumnya"
            opsi={[{ nilai: "tahun-lalu", label: "Periode sama tahun lalu" }, { nilai: "tidak", label: "Tanpa pembanding" }]} />
        </Saring>
        {f && (
          <div className="-mt-3 flex flex-wrap items-center gap-2 text-sm" aria-label="Saringan aktif">
            <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">Periode {tanggal(f.dari)} – {tanggal(f.sampai)}</span>
            {d?.banding && <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">Pembanding {tanggal(d.banding.dari)} – {tanggal(d.banding.sampai)}</span>}
            {aktif.map((a) => (
              <span key={a.label} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-white" title={`Berlaku untuk: ${a.berlaku}`}>
                {a.label}<Link href={a.hapus} className="ml-1 rounded-full text-gray-300 hover:text-white" aria-label={`Hapus saringan ${a.label}`}><i className="ri-close-line" aria-hidden /></Link>
              </span>
            ))}
            {diubah && <Link href="/laporan" className="font-medium text-ktu-red hover:underline">Atur ulang saringan</Link>}
          </div>
        )}
      </div>

      {galat && <Info nada="bahaya">{galat} <Link href="/laporan" className="font-medium underline">Kembali ke saringan bawaan</Link>.</Info>}

      {d && f && <Isi d={d} f={f} />}

      <Bagian id="rinci" judul="Laporan rinci" sub={`Tabel per dokumen/barang untuk ditelusuri${punya(u, "ekspor") ? " dan diekspor ke CSV" : ""}.`}>
        {rinci.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rinci.map((j) => (
              <li key={j}>
                <Link href={`/laporan/${j}`} className="group flex h-full items-start gap-4 rounded-2xl bg-white p-5 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-100 text-lg text-primary transition-colors group-hover:text-ktu-red"><i className={JENIS_LAPORAN[j].ikon} aria-hidden /></span>
                  <span className="min-w-0"><span className="block font-semibold text-primary">{JENIS_LAPORAN[j].judul}</span><span className="mt-1 block text-sm text-gray-600">{JENIS_LAPORAN[j].ket}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Kosong judul="Belum ada laporan rinci untuk akses Anda" teks="Laporan mengikuti modul yang boleh Anda lihat." ikon="ri-bar-chart-box-line" />}
      </Bagian>
    </div>
  );
}

function Isi({ d, f }: { d: DasborLaporan; f: SaringanLaporan }) {
  const r: Rentang = { dari: f.dari, sampai: f.sampai };
  const per = NAMA_SATUAN[f.satuan];
  const b = d.boleh;
  // Ember pertama/terakhir yang terpotong batas periode (mis. bulan berjalan) disebut di subjudul grafik tren.
  const tidakGenap = d.deret.filter((x) => emberTidakGenap(x.awal, f.satuan, r)).map((x) => labelEmberPanjang(x.awal, f.satuan, r));
  const catatanEmber = tidakGenap.length ? ` Belum genap satu ${per}: ${tidakGenap.join(" dan ")}.` : "";
  const kpi = (kunci: string[]) => <GridKPI kartu={kunci.filter((k) => metrik(k).nilai(d.angka) !== undefined).map((k) => {
    const m = metrik(k);
    return { kunci: k, nilai: formatNilai(m.nilai(d.angka), m.format), isi: (lebar: boolean) => <KPI m={m} d={d} lebar={lebar} /> };
  })} />;
  const sebagian = d.banding && METRIK.some((m) => m.sumber && m.nilai(d.angka) !== undefined && kelengkapanData(d.awal[m.sumber], d.banding!) === "sebagian");

  const aktivitas = keTitik(d.deret, f.satuan, r, {
    ...(b.stok ? { stok: (x: Ember) => num("stok_masuk")(x) + num("stok_keluar")(x) } : {}),
    ...(b.pr ? { pr: num("pr") } : {}), ...(b.po ? { po: num("po") } : {}), ...(b.sj ? { sj: num("sj_kirim") } : {}),
  });
  const seriAktivitas = [
    b.stok && { kunci: "stok", label: "Pergerakan stok (baris)" }, b.pr && { kunci: "pr", label: "PR dibuat" },
    b.po && { kunci: "po", label: "PO terbit" }, b.sj && { kunci: "sj", label: "SJ dikirim" },
  ].filter((x): x is { kunci: string; label: string } => !!x);

  return (
    <>
      {sebagian && (
        <Info>Sebagian periode pembanding ({tanggal(d.banding!.dari)} – {tanggal(d.banding!.sampai)}) berada sebelum catatan pertama di sistem. Nilai pembanding bertanda <sup>*</sup> belum lengkap, sehingga perubahannya tidak dihitung. Pilih periode yang lebih baru atau &ldquo;Tanpa pembanding&rdquo;.</Info>
      )}
      <nav aria-label="Bagian laporan" className="flex flex-wrap gap-2 text-sm">
        {[["ringkasan", "Ringkasan"], b.pr || b.po ? ["pengadaan", "Pengadaan"] : null, b.stok ? ["persediaan", "Persediaan"] : null, b.sj ? ["distribusi", "Distribusi"] : null,
          b.karyawan || b.rit ? ["sdm", "SDM"] : null, ["perbandingan", "Perbandingan periode"], ["rinci", "Laporan rinci"]].filter((x): x is string[] => !!x).map(([id, l]) => (
          <a key={id} href={`#${id}`} className="rounded-full bg-white px-3 py-1 font-medium text-gray-600 shadow-sm hover:text-primary">{l}</a>
        ))}
      </nav>

      {/* 1. Ringkasan operasional */}
      <Bagian id="ringkasan" judul="Ringkasan operasional" sub={`Aktivitas perusahaan dalam periode terpilih${d.banding ? ", dibandingkan dengan periode pembanding" : ""}.`}>
        {kpi(["stokMasuk", "stokKeluar", "prDibuat", "poTerbit", "nilaiPembelian", "sjDikirim", "rit", "karyawanMasuk"])}
        {seriAktivitas.length > 0 && (
          <KartuGrafik judul={`Tren aktivitas operasional per ${per}`} sub={`Jumlah dokumen/baris per periode — bukan jumlah unit barang.${catatanEmber}`}>
            {adaNilai(aktivitas) ? <GrafikGaris titik={aktivitas} seri={seriAktivitas} format="angka" judul={`Tren aktivitas operasional per ${per}`} />
              : <KosongGrafik judul="Belum ada aktivitas dalam periode ini" teks="Tidak ada dokumen atau pergerakan stok yang tercatat untuk periode dan saringan ini." />}
          </KartuGrafik>
        )}
      </Bagian>

      {/* 2. Pengadaan */}
      {(b.pr || b.po) && (
        <Bagian id="pengadaan" judul="Pengadaan & pembelian" sub="Permintaan barang, purchase order, nilai pembelian, dan waktu proses.">
          {kpi(["prDibuat", "poTerbit", "medianPrKePo", "medianPoKeTerima"])}
          {b.harga ? (() => {
            const t = keTitik(d.deret, f.satuan, r, { nilai: num("nilai") });
            return (
              <KartuGrafik judul={`Nilai pembelian per ${per}`} sub={`Subtotal baris PO yang terbit (sebelum PPN & biaya tambahan), menurut tanggal terbit; PO dibatalkan tidak dihitung.${catatanEmber}`}>
                {adaNilai(t) ? <GrafikKolom titik={t} seri={[{ kunci: "nilai", label: "Nilai pembelian" }]} format="rupiah" judul={`Nilai pembelian per ${per}`} />
                  : <KosongGrafik judul="Belum ada PO terbit" teks="Tidak ada PO yang terbit dalam periode dan saringan ini." />}
              </KartuGrafik>
            );
          })() : b.po && <Info>Nilai pembelian tidak ditampilkan karena Anda tidak memegang izin melihat harga.</Info>}
          <div className="grid gap-5 lg:grid-cols-2">
            {b.pr && (
              <KartuGrafik judul="Status permintaan barang (PR)" sub="PR bertanggal dalam periode, menurut status saat ini.">
                {d.rincian.prStatus?.length ? <GrafikBatang baris={keBatang(d.rincian.prStatus, ["nilai"], true)} seri={[{ kunci: "nilai", label: "Jumlah PR" }]} format="angka" judul="Status PR" kolomLabel="Status" />
                  : <KosongGrafik judul="Belum ada PR" teks="Tidak ada permintaan barang dalam periode dan saringan ini." />}
              </KartuGrafik>
            )}
            {b.po && (
              <KartuGrafik judul="Status purchase order (PO)" sub="PO bertanggal dalam periode, menurut status saat ini.">
                {d.rincian.poStatus?.length ? <GrafikBatang baris={keBatang(d.rincian.poStatus, ["nilai"], true)} seri={[{ kunci: "nilai", label: "Jumlah PO" }]} format="angka" judul="Status PO" kolomLabel="Status" />
                  : <KosongGrafik judul="Belum ada PO" teks="Tidak ada purchase order dalam periode dan saringan ini." />}
              </KartuGrafik>
            )}
          </div>
        </Bagian>
      )}

      {/* 3. Persediaan */}
      {b.stok && (
        <Bagian id="persediaan" judul="Persediaan & gudang" sub="Pergerakan stok dihitung per baris barang; jumlah unit tidak dijumlahkan lintas barang karena satuannya berbeda.">
          {kpi(["stokMasuk", "stokKeluar"])}
          {(() => {
            const t = keTitik(d.deret, f.satuan, r, { masuk: num("stok_masuk"), keluar: num("stok_keluar") });
            return (
              <KartuGrafik judul={`Stok masuk dan keluar per ${per}`} sub={`Jumlah baris pergerakan, termasuk barang masuk/keluar manual, surat jalan, dan retur. Koreksi tidak termasuk.${catatanEmber}`}>
                {adaNilai(t) ? <GrafikKolom titik={t} seri={[{ kunci: "masuk", label: "Masuk" }, { kunci: "keluar", label: "Keluar" }]} format="angka" judul={`Stok masuk dan keluar per ${per}`} />
                  : <KosongGrafik judul="Belum ada pergerakan stok" teks="Tidak ada pergerakan stok untuk periode dan saringan ini." />}
              </KartuGrafik>
            );
          })()}
          <div className="grid gap-5 lg:grid-cols-2">
            <KartuGrafik judul="Aktivitas stok per site" sub="Baris pergerakan masuk & keluar di gudang setiap site.">
              {d.rincian.stokSite?.length ? <GrafikBatang baris={keBatang(d.rincian.stokSite, ["masuk", "keluar"])} seri={[{ kunci: "masuk", label: "Masuk" }, { kunci: "keluar", label: "Keluar" }]} format="angka" judul="Aktivitas stok per site" kolomLabel="Site" />
                : <KosongGrafik judul="Belum ada aktivitas" teks="Tidak ada pergerakan stok di site mana pun untuk saringan ini." />}
            </KartuGrafik>
            <KartuGrafik judul="Penggunaan barang per gudang" sub="Baris barang keluar per gudang dalam periode.">
              {d.rincian.stokGudang?.length ? <GrafikBatang baris={keBatang(d.rincian.stokGudang, ["nilai"])} seri={[{ kunci: "nilai", label: "Baris keluar" }]} format="angka" judul="Penggunaan barang per gudang" kolomLabel="Gudang" />
                : <KosongGrafik judul="Belum ada barang keluar" teks="Tidak ada barang keluar dari gudang mana pun untuk saringan ini." />}
            </KartuGrafik>
          </div>
          <KartuGrafik judul="Barang yang paling sering keluar" sub="8 barang dengan baris keluar terbanyak; jumlah unit per barang ada di tooltip & tabel data (satuan masing-masing).">
            {d.rincian.barangKeluar?.length ? (
              <GrafikBatang baris={d.rincian.barangKeluar.map((x) => ({ label: String(x.label), nilai: { nilai: Number(x.nilai) }, keterangan: `Total keluar ${formatNilai(Number(x.qty), "angka")} ${x.satuan}` }))}
                seri={[{ kunci: "nilai", label: "Baris keluar" }]} format="angka" judul="Barang yang paling sering keluar" kolomLabel="Barang" />
            ) : <KosongGrafik judul="Belum ada barang keluar" teks="Tidak ada barang keluar untuk periode dan saringan ini." />}
          </KartuGrafik>
        </Bagian>
      )}

      {/* 4. Distribusi */}
      {b.sj && (
        <Bagian id="distribusi" judul="Distribusi & logistik" sub="Surat jalan dari gudang ke site: volume, status, tujuan, dan kecepatan penyelesaian.">
          {kpi(["sjDikirim", "sjDiterima", "sjTepat", "medianJamKirim"])}
          {(() => {
            const t = keTitik(d.deret, f.satuan, r, { kirim: num("sj_kirim"), terima: num("sj_terima") });
            return (
              <KartuGrafik judul={`Surat jalan dikirim dan diterima per ${per}`} sub={`Dikirim menurut waktu kirim; diterima menurut waktu konfirmasi di site.${catatanEmber}`}>
                {adaNilai(t) ? <GrafikGaris titik={t} seri={[{ kunci: "kirim", label: "Dikirim" }, { kunci: "terima", label: "Diterima" }]} format="angka" judul={`Surat jalan dikirim dan diterima per ${per}`} />
                  : <KosongGrafik judul="Belum ada pengiriman" teks="Tidak ada surat jalan yang dikirim atau diterima untuk periode dan saringan ini." />}
              </KartuGrafik>
            );
          })()}
          <div className="grid gap-5 lg:grid-cols-2">
            <KartuGrafik judul="Status surat jalan" sub="SJ bertanggal dalam periode, menurut status saat ini.">
              {d.rincian.sjStatus?.length ? <GrafikBatang baris={keBatang(d.rincian.sjStatus, ["nilai"], true)} seri={[{ kunci: "nilai", label: "Jumlah SJ" }]} format="angka" judul="Status surat jalan" kolomLabel="Status" />
                : <KosongGrafik judul="Belum ada surat jalan" teks="Tidak ada surat jalan dalam periode dan saringan ini." />}
            </KartuGrafik>
            <KartuGrafik judul="Pengiriman per site tujuan" sub="SJ yang dikirim dalam periode, per site tujuan.">
              {d.rincian.sjSite?.length ? <GrafikBatang baris={keBatang(d.rincian.sjSite, ["nilai"])} seri={[{ kunci: "nilai", label: "SJ dikirim" }]} format="angka" judul="Pengiriman per site tujuan" kolomLabel="Site tujuan" />
                : <KosongGrafik judul="Belum ada pengiriman" teks="Tidak ada surat jalan yang dikirim dalam periode dan saringan ini." />}
            </KartuGrafik>
          </div>
        </Bagian>
      )}

      {/* 5. SDM */}
      {(b.karyawan || b.rit) && (
        <Bagian id="sdm" judul="Sumber daya manusia" sub="Tenaga kerja dan produktivitas berdasarkan data yang benar-benar tercatat.">
          <KartuGrafik judul="Tren kehadiran" sub="Kehadiran harian karyawan.">
            <KosongGrafik judul="Data kehadiran belum tersedia" teks="KTU-OMS belum memiliki modul absensi, sehingga tidak ada sumber data kehadiran. Grafik ini akan muncul setelah data kehadiran tercatat di sistem." />
          </KartuGrafik>
          {b.karyawan && d.rincian.karyawanStatus && (
            <>
              <GridKPI kartu={[
                ...([["Karyawan aktif", d.rincian.karyawanStatus.aktif, "posisi saat ini"], ["Karyawan nonaktif", d.rincian.karyawanStatus.nonaktif, "posisi saat ini"],
                  ["Aktif tanpa site", d.rincian.karyawanStatus.tanpaSite, "belum ditempatkan"]] as const).map(([l, v, k]) => {
                  const nilai = formatNilai(v, "angka");
                  return { kunci: l, nilai, isi: (lebar: boolean) => <KartuAngka label={l} nilai={nilai} ket={k} lebar={lebar} /> };
                }),
                ...(metrik("karyawanMasuk").nilai(d.angka) !== undefined ? [{ kunci: "karyawanMasuk", nilai: formatNilai(metrik("karyawanMasuk").nilai(d.angka), "angka"),
                  isi: (lebar: boolean) => <KPI m={metrik("karyawanMasuk")} d={d} lebar={lebar} /> }] : []),
              ]} />
              <div className="grid gap-5 lg:grid-cols-2">
                <KartuGrafik judul="Karyawan aktif per site" sub="Posisi saat ini (tidak dipengaruhi rentang tanggal).">
                  {d.rincian.karyawanSite?.length ? <GrafikBatang baris={keBatang(d.rincian.karyawanSite, ["nilai"])} seri={[{ kunci: "nilai", label: "Karyawan aktif" }]} format="angka" judul="Karyawan aktif per site" kolomLabel="Site" />
                    : <KosongGrafik judul="Belum ada karyawan aktif" teks="Tidak ada karyawan aktif untuk saringan site ini." />}
                </KartuGrafik>
                <KartuGrafik judul="Karyawan aktif per jabatan" sub="Posisi saat ini; jabatan di luar 7 terbanyak digabung.">
                  {d.rincian.karyawanJabatan?.length ? <GrafikBatang baris={ringkasKategori(keBatang(d.rincian.karyawanJabatan, ["nilai"]), "nilai")} seri={[{ kunci: "nilai", label: "Karyawan aktif" }]} format="angka" judul="Karyawan aktif per jabatan" kolomLabel="Jabatan" />
                    : <KosongGrafik judul="Belum ada karyawan aktif" teks="Tidak ada karyawan aktif untuk saringan site ini." />}
                </KartuGrafik>
              </div>
            </>
          )}
          {b.rit && (
            <>
              {kpi(["rit", "ritPerCatatan", "driverRit"])}
              {(() => {
                const t = keTitik(d.deret, f.satuan, r, { rit: num("rit") });
                return (
                  <KartuGrafik judul={`Produktivitas driver: rit tercatat per ${per}`} sub={`Jumlah rit dari catatan ritase yang berlaku. Ini indikator volume kerja, bukan nilai insentif (formula insentif KTU belum divalidasi).${catatanEmber}`}>
                    {adaNilai(t) ? <GrafikKolom titik={t} seri={[{ kunci: "rit", label: "Rit tercatat" }]} format="angka" judul={`Rit tercatat per ${per}`} />
                      : <KosongGrafik judul="Belum ada catatan ritase" teks="Tidak ada ritase yang tercatat untuk periode dan saringan site ini." />}
                  </KartuGrafik>
                );
              })()}
            </>
          )}
        </Bagian>
      )}

      {/* 6. Perbandingan periode. Pembungkus gulir tabel diberi `relative` agar elemen sr-only (absolute) ikut terpotong area gulir
          dan tidak melebarkan halaman di ponsel. */}
      <Bagian id="perbandingan" judul="Perbandingan periode" sub="Perubahan nilai dan persentase, dengan periode yang dibandingkan tertulis jelas.">
        <Kartu judul={d.banding ? `Periode terpilih vs pembanding` : "Periode terpilih"}>
          {d.banding ? (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-3 text-left text-xs text-gray-500">
                  {tanggal(f.dari)} – {tanggal(f.sampai)} dibandingkan dengan {tanggal(d.banding.dari)} – {tanggal(d.banding.sampai)} ({f.banding === "tahun-lalu" ? "periode sama tahun lalu" : "periode sepanjang ini tepat sebelumnya"}).
                </caption>
                <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                  <th scope="col" className="py-2 font-medium">Metrik</th><th scope="col" className="py-2 pl-3 text-right font-medium">Periode terpilih</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Pembanding</th><th scope="col" className="py-2 pl-3 text-right font-medium">Perubahan</th></tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {METRIK.filter((m) => m.nilai(d.angka) !== undefined).map((m) => {
                    const kini = m.nilai(d.angka), bb = nilaiBanding(m, d);
                    return (
                      <tr key={m.kunci}>
                        <td className="py-2"><span className="font-medium text-primary">{m.label}</span><span className="block text-xs text-gray-500">{m.ket}</span></td>
                        <td className="angka py-2 pl-3 text-right tabular-nums">{formatNilai(kini, m.format)}</td>
                        <td className="angka py-2 pl-3 text-right tabular-nums">{bb.v === null ? <span className="text-gray-400">tidak tersedia</span> : formatNilai(bb.v, m.format)}{bb.lengkap === "sebagian" && <sup>*</sup>}</td>
                        <td className="py-2 pl-3 text-right text-xs"><TeksPerubahan kini={kini} dulu={bb.v} format={m.format} lengkap={bb.lengkap} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-gray-600">Pembanding dimatikan. Pilih &ldquo;Periode sebelumnya&rdquo; atau &ldquo;Periode sama tahun lalu&rdquo; pada saringan untuk melihat perubahan.</p>}
        </Kartu>
        <BulanKeBulan d={d} f={f} />
      </Bagian>
    </>
  );
}

/** Tabel bulan ke bulan (bulan kalender). Perubahan tidak dihitung bila bulan sebelumnya belum punya catatan lengkap. */
function BulanKeBulan({ d, f }: { d: DasborLaporan; f: SaringanLaporan }) {
  const b = d.boleh;
  const kolom: { kunci: string; label: string; format: Format; sumber: Sumber; v: (x: Ember) => number }[] = [
    ...(b.stok ? [{ kunci: "stok", label: "Pergerakan stok", format: "angka" as Format, sumber: "stok" as Sumber, v: (x: Ember) => num("stok_masuk")(x) + num("stok_keluar")(x) }] : []),
    ...(b.pr ? [{ kunci: "pr", label: "PR dibuat", format: "angka" as Format, sumber: "pr" as Sumber, v: num("pr") }] : []),
    ...(b.po ? [{ kunci: "po", label: "PO terbit", format: "angka" as Format, sumber: "po" as Sumber, v: num("po") }] : []),
    ...(b.harga ? [{ kunci: "nilai", label: "Nilai pembelian", format: "rupiah" as Format, sumber: "po" as Sumber, v: num("nilai") }] : []),
    ...(b.sj ? [{ kunci: "sj", label: "SJ dikirim", format: "angka" as Format, sumber: "sj" as Sumber, v: num("sj_kirim") }] : []),
    ...(b.rit ? [{ kunci: "rit", label: "Rit tercatat", format: "angka" as Format, sumber: "rit" as Sumber, v: num("rit") }] : []),
  ];
  if (!kolom.length) return null;
  const bulan = d.bulanan;
  const akhirBulan = (awal: string) => { const [y, m] = awal.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
  return (
    <Kartu judul="Perbandingan bulan ke bulan">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="mb-3 text-left text-xs text-gray-500">Bulan kalender penuh yang bersinggungan dengan periode. Perubahan = terhadap bulan sebelumnya; tidak dihitung untuk bulan berjalan (s.d. {tanggal(f.sampai)}) dan bila bulan sebelumnya belum punya catatan lengkap.</caption>
          <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th scope="col" className="py-2 font-medium">Bulan</th>
            {kolom.map((k) => <th key={k.kunci} scope="col" className="py-2 pl-3 text-right font-medium">{k.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100">
            {bulan.slice(1).map((x, i) => {
              const sebelum = bulan[i];
              const berjalan = akhirBulan(x.awal) > f.sampai;
              const rentangSebelum = { dari: sebelum.awal, sampai: akhirBulan(sebelum.awal) };
              return (
                <tr key={x.awal}>
                  <th scope="row" className="py-2 text-left font-medium text-primary">{labelEmberPanjang(x.awal, "month", { dari: x.awal, sampai: f.sampai })}{berjalan && <span className="block text-xs font-normal text-gray-500">berjalan, belum sebanding</span>}</th>
                  {kolom.map((k) => {
                    const kini = k.v(x);
                    const lengkap = k.sumber ? kelengkapanData(d.awal[k.sumber], rentangSebelum) : "penuh";
                    const p = lengkap === "penuh" && !berjalan ? hitungPerubahan(kini, k.v(sebelum)) : null;
                    return (
                      <td key={k.kunci} className="py-2 pl-3 text-right">
                        <span className="angka block tabular-nums">{formatNilai(kini, k.format)}</span>
                        <span className="block text-xs text-gray-500">
                          {!p ? "—" : p.jenis === "sama" ? "tetap" : p.jenis === "baru" ? "baru" : p.jenis === "berubah" ? `${p.persen > 0 ? "+" : "−"}${formatNilai(Math.abs(p.persen), "persen")}` : "—"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Kartu>
  );
}
