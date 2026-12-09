import Link from "next/link";
import { muat } from "@/lib/halaman";
import { MODUL_AUDIT, cariAudit, pilihanAudit, type BarisAudit } from "@/lib/services/jejak";
import { waktu } from "@/lib/format";
import { Daftar, Info, JudulHalaman, Kosong, Lencana, kelasTombol } from "@/components/ui";
import { Saring, SaringPilih, SaringTanggal, SaringTeks } from "@/components/saring";

export const metadata = { title: "Jejak Audit" };
type SP = { cari?: string; dari?: string; sampai?: string; pengguna?: string; modul?: string; aksi?: string; hasil?: string; hal?: string };
const PERAN: Record<string, string> = { ADMIN: "Admin", MANAJEMEN: "Manajemen", KARYAWAN: "Karyawan" };

function tautanHal(sp: SP, hal: number) {
  const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "hal") as [string, string][]);
  if (hal > 1) q.set("hal", String(hal));
  const s = q.toString();
  return s ? `/admin/audit?${s}` : "/admin/audit";
}

export default async function JejakAudit({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { d } = await muat("audit.lihat", async (k) => ({ h: await cariAudit(k, sp), p: await pilihanAudit(k) }));
  const { h, p } = d;
  const adaSaringan = Object.entries(sp).some(([k, v]) => v && k !== "hal");
  return (
    <>
      <JudulHalaman judul="Jejak Audit" sub="Catatan tindakan di sistem. Hanya-baca: catatan tidak bisa diubah atau dihapus oleh siapa pun lewat aplikasi." />
      <Saring aksi="/admin/audit">
        <SaringTeks name="cari" label="Cari" nilai={sp.cari} placeholder="Aksi, nama, catatan, nomor, alasan" />
        <SaringTanggal name="dari" label="Dari tanggal" nilai={sp.dari} />
        <SaringTanggal name="sampai" label="Sampai tanggal" nilai={sp.sampai} />
        <SaringPilih name="pengguna" label="Pengguna" nilai={sp.pengguna} semua="Semua pengguna" opsi={p.pengguna.map((u) => ({ nilai: u.id, label: `${u.nama_tampil} (${u.login_id})` }))} />
        <SaringPilih name="modul" label="Modul" nilai={sp.modul} semua="Semua modul" opsi={p.modul} />
        <SaringPilih name="aksi" label="Aksi" nilai={sp.aksi} semua="Semua aksi" opsi={p.aksi.map((a) => ({ nilai: a, label: a }))} />
        <SaringPilih name="hasil" label="Hasil" nilai={sp.hasil} semua="Semua hasil" opsi={[{ nilai: "BERHASIL", label: "Berhasil" }, { nilai: "DITOLAK", label: "Ditolak" }, { nilai: "GAGAL", label: "Gagal" }]} />
      </Saring>
      {h.peringatan.length > 0 && <div className="mb-5"><Info nada="bahaya">{h.peringatan.join(" ")}</Info></div>}
      {adaSaringan && <p className="-mt-2 mb-4 text-sm"><Link href="/admin/audit" className="text-gray-500 underline-offset-2 hover:text-primary hover:underline">Hapus semua saringan</Link></p>}
      <Daftar<BarisAudit> baris={h.baris} kunci={(r) => r.id} href={(r) => `/admin/audit/${r.id}`}
        kolom={[
          { judul: "Waktu", isi: (r) => <span className="whitespace-nowrap">{waktu(r.waktu)}</span> },
          { judul: "Pelaku", isi: (r) => r.pengguna_id
            ? <>{r.nama ?? r.login_id}<span className="block text-xs text-gray-500">{r.login_id}{r.peran ? ` · ${PERAN[r.peran] ?? r.peran}` : ""}</span></>
            : <span className="text-gray-500">{r.login_id ? <>ID tidak dikenal <span className="font-mono">{r.login_id}</span></> : "Sistem"}</span> },
          { judul: "Aksi", isi: (r) => <><span className="font-mono text-xs text-primary">{r.aksi}</span><span className="block text-xs text-gray-500">{MODUL_AUDIT[r.modul] ?? r.modul}</span></> },
          { judul: "Catatan terdampak", isi: (r) => r.entitas ? <>{r.entitas}{r.entitas_id && <span className="block max-w-[14rem] truncate font-mono text-xs text-gray-500" title={r.entitas_id}>{r.entitas_id}</span>}</> : "—", sembunyiHp: true },
          { judul: "Alasan", isi: (r) => r.alasan ? <span className="line-clamp-2 max-w-xs">{r.alasan}</span> : "—", sembunyiHp: true },
          { judul: "Hasil", isi: (r) => <Lencana status={r.hasil} /> },
        ]}
        kosong={<Kosong judul={adaSaringan ? "Tidak ada catatan yang cocok" : "Belum ada catatan audit"} teks={adaSaringan ? "Ubah atau hapus saringan." : undefined} ikon="ri-fingerprint-line" />} />
      {(h.hal > 1 || h.adaBerikutnya) && (
        <nav aria-label="Halaman" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
          <span>Halaman {h.hal} · {h.perHalaman} catatan per halaman, terbaru lebih dulu</span>
          <div className="flex gap-2">
            {h.hal > 1 && <Link href={tautanHal(sp, h.hal - 1)} className={kelasTombol("garis")} rel="prev"><i className="ri-arrow-left-s-line" aria-hidden />Lebih baru</Link>}
            {h.adaBerikutnya && <Link href={tautanHal(sp, h.hal + 1)} className={kelasTombol("garis")} rel="next">Lebih lama<i className="ri-arrow-right-s-line" aria-hidden /></Link>}
          </div>
        </nav>
      )}
    </>
  );
}
