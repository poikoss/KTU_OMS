import { Lencana } from "@/components/ui";

type R = { aktif: boolean; terkunci_sampai: string | null; wajib_ganti_password: boolean; mfa_aktif: boolean; peran_dasar: string };
/** Lencana status akun: aktif/nonaktif, terkunci, password sementara, MFA. */
export function StatusAkun({ r }: { r: R }) {
  const terkunci = r.terkunci_sampai && new Date(r.terkunci_sampai) > new Date();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Lencana status={r.aktif ? "AKTIF" : "NONAKTIF"} />
      {terkunci && <Lencana status="DITOLAK" label="Terkunci" />}
      {r.wajib_ganti_password && <Lencana status="DIAJUKAN" label="Password sementara" />}
      {r.peran_dasar !== "KARYAWAN" && !r.mfa_aktif && <Lencana status="DIAJUKAN" label="MFA belum aktif" />}
    </span>
  );
}
export const LABEL_PERAN: Record<string, string> = { ADMIN: "Admin", MANAJEMEN: "Manajemen", KARYAWAN: "Karyawan" };
