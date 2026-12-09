import { AreaTeks, FormAksi, TombolKirim, type StatusAksi } from "./form";
import { Info } from "./ui";

/** Kotak keputusan (setujui/tolak) untuk semua dokumen. Penolakan wajib beralasan (dicek di server). */
export function KotakPutusan({ aksi, id, boleh, alasan, labelSetuju = "Setujui", catatanSetuju }: {
  aksi: (s: StatusAksi, fd: FormData) => Promise<StatusAksi>; id: string; boleh: boolean; alasan?: string; labelSetuju?: string; catatanSetuju?: string;
}) {
  if (!boleh) return <Info>{alasan ?? "Anda tidak berwenang memutus dokumen ini."}</Info>;
  return (
    <FormAksi aksi={aksi}>
      <input type="hidden" name="id" value={id} />
      {catatanSetuju && <p className="text-sm text-gray-600">{catatanSetuju}</p>}
      <AreaTeks label="Catatan keputusan" name="catatan" placeholder="Wajib diisi bila menolak" rows={2} />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <TombolKirim gaya="utama" name="keputusan" value="SETUJUI"><i className="ri-check-line" aria-hidden /> {labelSetuju}</TombolKirim>
        <TombolKirim gaya="bahaya" name="keputusan" value="TOLAK"><i className="ri-close-line" aria-hidden /> Tolak</TombolKirim>
      </div>
    </FormAksi>
  );
}
