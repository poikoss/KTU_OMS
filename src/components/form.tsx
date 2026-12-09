"use client";
import { createContext, startTransition, useActionState, useCallback, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { cx, Info, kelasTombol, type GayaTombol } from "./ui";
import { tampilkanToast } from "./toast";

export type StatusAksi = { error?: string; ok?: string; rahasia?: { label: string; nilai: string }; tautan?: { href: string; label: string } } | null;
type Aksi = (s: StatusAksi, fd: FormData) => Promise<StatusAksi>;

/*
 * Dua gaya formulir:
 *  - internal (bawaan): kelas Noisecore — INPUT "px-4 py-3 rounded-button border border-gray-300
 *    focus:ring-2 focus:ring-primary/20 text-sm", label "block text-sm font-medium", toast untuk pesan berhasil.
 *  - halaman masuk/MFA/ganti password: gaya KTU yang sudah ada, dibungkus <GayaFormAuth> agar tidak berubah.
 */
const KonteksAuth = createContext(false);
/** Status "sedang diproses" dari FormAksi (dikirim manual, sehingga useFormStatus tidak mengetahuinya). */
const KonteksKirim = createContext<boolean | null>(null);
export function GayaFormAuth({ children }: { children: ReactNode }) {
  return <KonteksAuth.Provider value>{children}</KonteksAuth.Provider>;
}

const INPUT = "block w-full min-h-11 rounded-button border border-gray-300 bg-white px-4 py-3 text-sm text-primary placeholder:text-gray-400 transition-shadow focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-gray-50 disabled:text-gray-500";
const INPUT_AUTH = "block w-full min-h-11 rounded-[10px] border-0 bg-white px-3.5 py-2.5 text-[15px] text-ink-900 ring-1 ring-ink-200 placeholder:text-ink-400 transition-shadow focus:outline-none focus:ring-2 focus:ring-ink-900 disabled:bg-ink-50 disabled:text-ink-500";
const TOMBOL_AUTH = (besar: boolean) => cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium transition-[background-color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap bg-ink-900 text-white hover:bg-ink-700 shadow-sm", besar && "min-h-12 px-5 text-[15px]");

/** Kelas isian untuk komponen lain (BarisEditor). */
export const kelasIsian = INPUT;
/** Select bergaya sama dengan <Pilihan>: panah sendiri, bukan panah bawaan browser. */
const PANAH_PILIH = "appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9";
export const GAYA_PANAH = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%236b7280'%3E%3Cpath d='M12 15l-5-5h10z'/%3E%3C/svg%3E\")" };
export const kelasPilihan = cx(INPUT, PANAH_PILIH);

/** Token UUID v4 dari getRandomValues (crypto.randomUUID tidak tersedia di http LAN). */
function tokenBaru(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Formulir yang dikirim ke server action. Menampilkan pesan kesalahan dalam
 * bahasa sehari-hari, dan meminta konfirmasi untuk tindakan berdampak besar.
 */
export function FormAksi({ aksi, children, className = "", konfirmasi, kosongkanSetelahBerhasil = false, jagaPerubahan = false }: {
  aksi: Aksi; children: ReactNode; className?: string; konfirmasi?: string; kosongkanSetelahBerhasil?: boolean;
  /** Formulir panjang: peringatan browser bila halaman ditutup/dimuat ulang saat isian sudah diubah tetapi belum dikirim. */
  jagaPerubahan?: boolean;
}) {
  const auth = useContext(KonteksAuth);
  // Proteksi kirim ganda: selama satu kiriman diproses, kiriman berikutnya dari formulir ini diabaikan
  // (React mengantrekan kiriman, bukan membatalkannya). Token dikirim bersama formulir dan diklaim
  // server sekali saja; token baru dibuat setelah server menjawab. Bila jaringan putus tanpa jawaban,
  // token lama dipakai lagi sehingga kiriman ulang tidak tercatat dua kali.
  const sedang = useRef(false);
  const token = useRef<string | null>(null);
  const aksiDenganToast = useCallback(async (s: StatusAksi, fd: FormData) => {
    token.current ??= tokenBaru();
    fd.set("_kunci", token.current);
    try {
      const r = await aksi(s, fd);
      token.current = null;
      // Pesan berhasil biasa ditampilkan sebagai toast Noisecore, langsung saat aksi selesai, sehingga tetap
      // terlihat walaupun formulirnya ikut hilang (mis. tombol "Cabut" pada baris yang dihapus).
      if (r?.ok && !auth && !r.tautan) tampilkanToast(r.ok);
      return r;
    } catch (e) {
      // Gagal jaringan (fetch TypeError): jawaban server tidak diketahui, token lama dipertahankan.
      // Selain itu (mis. redirect dari server) token diganti agar kiriman berikutnya tidak tertolak.
      if (!(e instanceof TypeError)) token.current = null;
      throw e;
    } finally {
      sedang.current = false;
    }
  }, [aksi, auth]);
  const [state, formAction, pending] = useActionState(aksiDenganToast, null);
  const ref = useRef<HTMLFormElement>(null);
  const berubah = useRef(false);
  useEffect(() => {
    if (!jagaPerubahan) return;
    const cegah = (e: BeforeUnloadEvent) => { if (berubah.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", cegah);
    return () => window.removeEventListener("beforeunload", cegah);
  }, [jagaPerubahan]);
  // Isian hanya dikosongkan bila formulir memintanya dan aksi berhasil. Saat gagal, isian dibiarkan
  // agar pengguna cukup memperbaiki yang salah (React 19 me-reset otomatis bila memakai <form action>).
  useEffect(() => {
    if (state?.ok) berubah.current = false;
    if (state?.ok && kosongkanSetelahBerhasil) ref.current?.reset();
    if (state?.error) ref.current?.querySelector('[role="alert"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state, kosongkanSetelahBerhasil]);
  // Pesan berhasil yang membawa tautan tetap ditampilkan di formulir agar tautannya bisa diklik.
  const okSebaris = state?.ok && (auth || state.tautan);
  return (
    <form ref={ref} action={formAction} className={cx("space-y-4", className)}
      onInput={() => { berubah.current = true; }}
      onSubmit={(e) => {
        // Setelah hydration, kiriman ditangani di sini (bukan oleh <form action>) agar React tidak
        // me-reset isian. Atribut action tetap ada untuk kiriman sebelum hydration (tetap POST).
        e.preventDefault();
        if (sedang.current || (konfirmasi && !window.confirm(konfirmasi))) return;
        sedang.current = true;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(fd));
      }}>
      <KonteksKirim.Provider value={pending}>
      {state?.error && <Info nada="bahaya">{state.error}</Info>}
      {okSebaris && <Info nada="baik">{state.ok}{state.tautan && <> <a href={state.tautan.href} className="font-semibold underline underline-offset-2">{state.tautan.label} →</a></>}</Info>}
      {state?.rahasia && (
        <div className="rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 p-4">
          <p className="text-sm text-gray-600">{state.rahasia.label}</p>
          <p className="mt-1 select-all font-mono text-xl font-semibold tracking-wider text-primary">{state.rahasia.nilai}</p>
          <p className="mt-2 text-xs text-gray-500">Hanya ditampilkan sekali. Serahkan langsung ke pemilik akun. Ia wajib menggantinya saat masuk.</p>
        </div>
      )}
      {children}
      </KonteksKirim.Provider>
    </form>
  );
}

export function TombolKirim({ children, gaya = "utama", besar = false, className = "", name, value }: { children: ReactNode; gaya?: GayaTombol; besar?: boolean; className?: string; name?: string; value?: string }) {
  const status = useFormStatus();
  const pending = useContext(KonteksKirim) ?? status.pending;
  const auth = useContext(KonteksAuth);
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cx(auth ? TOMBOL_AUTH(besar) : kelasTombol(gaya, besar), className)} aria-busy={pending}>
      {pending ? <><i className="ri-loader-4-line animate-spin text-base" aria-hidden /> Memproses…</> : children}
    </button>
  );
}

export function Label({ label, wajib, petunjuk, children, htmlFor }: { label: string; wajib?: boolean; petunjuk?: ReactNode; children: ReactNode; htmlFor?: string }) {
  const auth = useContext(KonteksAuth);
  return (
    <div className={auth ? "space-y-1.5" : "space-y-1"}>
      <label htmlFor={htmlFor} className={cx("block text-sm font-medium", auth ? "text-ink-800" : "text-primary")}>
        {label} {wajib ? <span className="text-ktu-red" aria-label="wajib">*</span> : <span className={cx("font-normal", auth ? "text-ink-400" : "text-gray-400")}>(boleh kosong)</span>}
      </label>
      {children}
      {petunjuk && <p className={cx("text-xs", auth ? "text-ink-500" : "text-gray-500")}>{petunjuk}</p>}
    </div>
  );
}

/**
 * id unik per isian. Dulu "f-{name}", sehingga dua formulir dengan isian bernama sama di satu halaman
 * (mis. "alasan") memakai id kembar dan label menunjuk ke isian yang salah.
 */
function useIdIsian(name: string, id?: string) {
  const auto = useId();
  return id ?? `f-${name}-${auto.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function useKelasInput() {
  return useContext(KonteksAuth) ? INPUT_AUTH : INPUT;
}

export function Isian({ label, name, wajib, petunjuk, type = "text", ...p }: { label: string; name: string; wajib?: boolean; petunjuk?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const k = useKelasInput();
  const fid = useIdIsian(name, p.id);
  return (
    <Label label={label} wajib={wajib} petunjuk={petunjuk} htmlFor={fid}>
      <input id={fid} name={name} type={type} required={wajib} className={k} {...p} />
    </Label>
  );
}

export function AreaTeks({ label, name, wajib, petunjuk, ...p }: { label: string; name: string; wajib?: boolean; petunjuk?: ReactNode } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const k = useKelasInput();
  const fid = useIdIsian(name, p.id);
  return (
    <Label label={label} wajib={wajib} petunjuk={petunjuk} htmlFor={fid}>
      <textarea id={fid} name={name} required={wajib} rows={3} className={cx(k, "min-h-24")} {...p} />
    </Label>
  );
}

export function Pilihan({ label, name, wajib, petunjuk, opsi, kosong = "— Pilih —", ...p }: {
  label: string; name: string; wajib?: boolean; petunjuk?: ReactNode; opsi: { nilai: string; label: string }[]; kosong?: string | null;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const k = useKelasInput();
  const fid = useIdIsian(name, p.id);
  return (
    <Label label={label} wajib={wajib} petunjuk={petunjuk} htmlFor={fid}>
      <select id={fid} name={name} required={wajib} className={cx(k, PANAH_PILIH)} style={GAYA_PANAH} {...p}>
        {kosong !== null && <option value="">{kosong}</option>}
        {opsi.map((o) => <option key={o.nilai} value={o.nilai}>{o.label}</option>)}
      </select>
    </Label>
  );
}
