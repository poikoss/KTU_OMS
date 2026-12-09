import Link from "next/link";
import { notFound } from "next/navigation";
import { muat } from "@/lib/halaman";
import { MODUL_AUDIT, detailAudit } from "@/lib/services/jejak";
import { Salah } from "@/lib/galat";
import { waktu } from "@/lib/format";
import { punya } from "@/lib/izin";
import { Info, JudulHalaman, Kartu, Lencana, Rincian, cx } from "@/components/ui";

export const metadata = { title: "Catatan audit" };
const PERAN: Record<string, string> = { ADMIN: "Admin", MANAJEMEN: "Manajemen", KARYAWAN: "Karyawan" };

const teks = (v: unknown) => (v === undefined ? "" : v === null ? "kosong" : typeof v === "object" ? JSON.stringify(v) : String(v));
const objek = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Perbandingan sebelum/sesudah per kolom. Hanya menampilkan apa yang tercatat. */
function Perubahan({ sebelum, sesudah }: { sebelum: unknown; sesudah: unknown }) {
  if (sebelum === null && sesudah === null) return <p className="text-sm text-gray-500">Tindakan ini tidak menyimpan data sebelum/sesudah.</p>;
  if ((sebelum === null || objek(sebelum)) && (sesudah === null || objek(sesudah))) {
    const a = (sebelum ?? {}) as Record<string, unknown>, b = (sesudah ?? {}) as Record<string, unknown>;
    const kunci = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return (
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[32rem] text-sm">
          <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <th className="px-5 py-3 font-medium sm:px-6">Kolom</th><th className="px-3 py-3 font-medium">Sebelum</th><th className="px-3 py-3 font-medium sm:pr-6">Sesudah</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {kunci.map((k) => {
              // "berubah" hanya bila kolom tercatat di kedua sisi dan nilainya berbeda.
              const beda = sebelum !== null && sesudah !== null && k in a && k in b && teks(a[k]) !== teks(b[k]);
              return (
                <tr key={k} className={cx(beda && "bg-amber-50/60")}>
                  <td className="px-5 py-2.5 align-top font-mono text-xs text-gray-700 sm:px-6">{k}{beda && <span className="ml-2 font-sans text-[11px] text-amber-800">berubah</span>}</td>
                  <td className="break-all px-3 py-2.5 align-top text-gray-600">{sebelum === null ? <span className="text-gray-400">tidak dicatat</span> : k in a ? teks(a[k]) : <span className="text-gray-400">—</span>}</td>
                  <td className="break-all px-3 py-2.5 align-top text-primary sm:pr-6">{sesudah === null ? <span className="text-gray-400">tidak dicatat</span> : k in b ? teks(b[k]) : <span className="text-gray-400">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[["Sebelum", sebelum], ["Sesudah", sesudah]].map(([l, v]) => (
        <div key={String(l)}><p className="mb-1 text-sm text-gray-500">{String(l)}</p><pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-gray-50 p-3 text-xs">{v === null ? "tidak dicatat" : JSON.stringify(v, null, 2)}</pre></div>
      ))}
    </div>
  );
}

export default async function DetailAudit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { u, d: a } = await muat("audit.lihat", async (k) => {
    try { return await detailAudit(k, id); } catch (e) { if (e instanceof Salah) return null; throw e; }
  });
  if (!a) notFound();
  return (
    <>
      <JudulHalaman judul={<span className="font-mono text-2xl sm:text-3xl">{a.aksi}</span>} sub={`Catatan #${a.id} · ${waktu(a.waktu)}`} kembali={{ href: "/admin/audit", label: "Jejak Audit" }} status={<Lencana status={a.hasil} />} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Kartu judul="Ringkasan">
            <Rincian data={[
              ["Waktu", waktu(a.waktu)],
              ["Pelaku", a.pengguna_id && punya(u, "akun.kelola") ? <Link key="p" href={`/admin/akun/${a.pengguna_id}`} className="underline-offset-2 hover:underline">{a.nama ?? a.login_id}</Link> : a.pengguna_id ? a.nama ?? a.login_id : a.login_id ? "ID tidak dikenal" : "Sistem"],
              ["ID login", a.login_id ? <span key="l" className="font-mono">{a.login_id}</span> : null],
              ["Peran (saat ini)", a.peran ? PERAN[a.peran] ?? a.peran : null],
              ["Modul", MODUL_AUDIT[a.modul] ?? a.modul],
              ["Aksi", <span key="a" className="font-mono text-sm">{a.aksi}</span>],
              ["Catatan terdampak", a.entitas],
              ["Nomor/ID catatan", a.entitas_id ? (a.href ? <Link key="e" href={a.href} className="break-all font-mono text-sm underline-offset-2 hover:underline">{a.entitas_id}</Link> : <span key="e" className="break-all font-mono text-sm">{a.entitas_id}</span>) : null],
              ["Hasil", <Lencana key="h" status={a.hasil} />],
            ]} />
            {a.alasan && <div className="mt-5 rounded-xl bg-gray-50 p-4"><p className="text-sm text-gray-500">Alasan / keterangan</p><p className="mt-1 whitespace-pre-line text-primary">{a.alasan}</p></div>}
            {a.loginDisamarkan && <div className="mt-4"><Info>ID login yang diketik tidak cocok dengan akun mana pun. Isinya disamarkan karena bisa berisi password yang salah ketik.</Info></div>}
            <p className="mt-4 text-xs text-gray-500">Peran adalah peran akun saat ini; peran pada waktu kejadian tidak tercatat di log.</p>
          </Kartu>
          <Kartu judul="Data sebelum & sesudah">
            <Perubahan sebelum={a.sebelum} sesudah={a.sesudah} />
            <p className="mt-4 text-xs text-gray-500">Kolom rahasia (password, kode MFA, token, data pribadi) selalu ditampilkan sebagai [disembunyikan]. Tanda — berarti kolom itu tidak dicatat pada sisi tersebut.</p>
          </Kartu>
        </div>
        <div className="min-w-0 space-y-5">
          <Kartu judul="Metadata permintaan">
            <dl className="space-y-4">
              <div><dt className="text-sm text-gray-500">Alamat IP</dt><dd className="mt-0.5 font-mono text-sm text-primary">{a.ip ?? "Tidak tercatat"}</dd></div>
              <div><dt className="text-sm text-gray-500">Perangkat / browser</dt><dd className="mt-0.5 break-words text-sm text-gray-700">{a.user_agent ?? "Tidak tercatat"}</dd></div>
            </dl>
          </Kartu>
          {a.entitas && a.entitas_id && (
            <Kartu judul="Riwayat catatan yang sama" aksi={<Link href={`/admin/audit?cari=${encodeURIComponent(a.entitas_id)}`} className="text-sm font-medium text-gray-500 hover:text-primary">Semua →</Link>}>
              {a.terkait.length ? (
                <ol className="-my-2 divide-y divide-gray-100">
                  {a.terkait.map((t: Record<string, string>) => (
                    <li key={t.id}><Link href={`/admin/audit/${t.id}`} className="flex items-center justify-between gap-2 py-2.5 transition-colors hover:text-ktu-red">
                      <span className="min-w-0"><span className="block truncate font-mono text-xs">{t.aksi}</span><span className="text-xs text-gray-500">{waktu(t.waktu)} · {t.login_id ?? "sistem"}</span></span>
                      <Lencana status={t.hasil} /></Link></li>
                  ))}
                </ol>
              ) : <p className="text-sm text-gray-500">Tidak ada catatan lain untuk {a.entitas} ini.</p>}
            </Kartu>
          )}
        </div>
      </div>
    </>
  );
}
