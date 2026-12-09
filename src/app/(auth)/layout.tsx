import { Logo, Ornamen } from "@/components/merek";
import { GayaFormAuth } from "@/components/form";

export default function LayoutAuth({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-ink-950 lg:flex-row">
      <aside className="relative overflow-hidden px-6 pb-12 pt-8 text-white lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:p-12">
        <Ornamen className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 text-white/10 lg:h-[34rem] lg:w-[34rem]" />
        <Ornamen className="pointer-events-none absolute -bottom-40 -left-32 hidden h-96 w-96 text-ktu-red/25 lg:block" />
        <div className="relative">
          <Logo lebar={96} pelat className="lg:[&_img]:w-[120px]" />
        </div>
        <div className="relative mt-8 lg:mt-0">
          <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-ink-400">
            <span className="h-0.5 w-8 rounded-full bg-ktu-red" aria-hidden /> Operations Management System
          </p>
          <h1 className="max-w-md text-[26px] font-bold leading-tight tracking-tight sm:text-3xl lg:text-5xl">
            Menghubungkan setiap proses. Menggerakkan operasional.
          </h1>
          <p className="mt-4 hidden max-w-md text-ink-300 lg:block">
            Sistem internal PT Karya Terang Utama.
          </p>
        </div>
        <p className="relative mt-8 hidden text-xs text-ink-500 lg:block">© PT Karya Terang Utama · Data perusahaan bersifat rahasia</p>
      </aside>
      <main className="relative -mt-8 flex flex-1 items-start justify-center rounded-t-3xl bg-ink-50 px-4 pb-10 pt-8 lg:mt-0 lg:items-center lg:rounded-none lg:px-10">
        <div className="w-full max-w-md animate-masuk"><GayaFormAuth>{children}</GayaFormAuth></div>
      </main>
    </div>
  );
}
