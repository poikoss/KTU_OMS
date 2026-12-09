"use client";
import { useEffect, useState } from "react";

/*
 * Toast Noisecore (js/app.js → toast()): pil di tengah bawah, bg-primary text-white,
 * rounded-full shadow-lg, hilang sendiri setelah 2,8 detik. Penampungnya dipasang di kerangka
 * aplikasi, jadi pesan tetap tampil walaupun formulir pengirimnya sudah hilang dari halaman.
 */
const EVENT = "ktu:toast";

export function tampilkanToast(pesan: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: pesan }));
}

export function PenampungToast() {
  const [t, setT] = useState<{ id: number; pesan: string } | null>(null);
  useEffect(() => {
    let jam: ReturnType<typeof setTimeout>;
    const dengar = (e: Event) => {
      setT({ id: Date.now(), pesan: (e as CustomEvent<string>).detail });
      clearTimeout(jam);
      jam = setTimeout(() => setT(null), 2800);
    };
    window.addEventListener(EVENT, dengar);
    return () => { window.removeEventListener(EVENT, dengar); clearTimeout(jam); };
  }, []);
  return (
    <div role="status" aria-live="polite" className="tanpa-cetak">
      {t && (
        <div key={t.id} className="toast pointer-events-none fixed bottom-6 left-1/2 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-white shadow-lg">
          <i className="ri-checkbox-circle-line text-base" aria-hidden />{t.pesan}
        </div>
      )}
    </div>
  );
}
