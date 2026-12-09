"use server";
import { redirect } from "next/navigation";
import { tx } from "@/lib/db";
import { audit } from "@/lib/audit";
import { buatSesi, hapusSesi, metaPermintaan, penggunaSaatIni, wajibMfa } from "@/lib/auth";
import { cekPasswordBaru, cocokPassword, hashPassword } from "@/lib/password";
import { cobaMasuk } from "@/lib/masuk";
import { cekKode, secretBaru } from "@/lib/totp";
import { dekripsi, enkripsi } from "@/lib/kripto";
import type { StatusAksi } from "@/components/form";

export async function aksiMasuk(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const loginId = String(fd.get("loginId") ?? "").trim().toLowerCase().slice(0, 60);
  const password = String(fd.get("password") ?? "").slice(0, 200);
  if (!loginId || !password) return { error: "Isi ID login dan password." };
  const meta = await metaPermintaan();
  const tujuan = await tx(null, async (db): Promise<string | { error: string }> => {
    const h = await cobaMasuk(db, loginId, password, meta);
    if (!h.ok) return { error: h.error };
    await buatSesi(db, h.penggunaId, false, meta);
    return h.wajibGanti ? "/ganti-password" : wajibMfa(h.peran) ? (h.mfaAktif ? "/mfa" : "/mfa/atur") : "/";
  });
  if (typeof tujuan === "string") redirect(tujuan);
  return tujuan;
}

/** Setelah verifikasi MFA, sesi lama diganti sesi baru (mencegah session fixation). */
async function naikkanSesi(penggunaId: string) {
  const meta = await metaPermintaan();
  const lama = await penggunaSaatIni();
  await tx(penggunaId, async (db) => {
    if (lama) await db.query("DELETE FROM sesi WHERE id = $1", [lama.sesiId]);
    await buatSesi(db, penggunaId, true, meta);
  });
}

export async function aksiMfa(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  const kode = String(fd.get("kode") ?? "");
  const meta = await metaPermintaan();
  const ok = await tx(u.id, async (db) => {
    const r = (await db.query("SELECT * FROM auth_mfa_saya()")).rows[0];
    if (!r?.mfa_secret_enc) return false;
    const langkah = cekKode(dekripsi(r.mfa_secret_enc), kode, r.mfa_langkah_terakhir === null ? null : Number(r.mfa_langkah_terakhir));
    // Database memeriksa ulang: langkah harus maju dan dekat waktu sekarang (kode tidak bisa dipakai ulang).
    const lolos = !!langkah && (await db.query("SELECT auth_mfa_konfirmasi($1) AS ok", [langkah])).rows[0].ok === true;
    await audit(db, meta, { penggunaId: u.id, loginId: u.loginId, aksi: r.mfa_aktif ? "auth.mfa" : "auth.mfa.aktifkan", hasil: lolos ? "BERHASIL" : "DITOLAK" });
    return lolos;
  });
  if (!ok) return { error: "Kode salah atau sudah kedaluwarsa. Lihat kode terbaru di aplikasi authenticator Anda, lalu coba lagi." };
  await naikkanSesi(u.id);
  redirect("/");
}

/** Menyiapkan secret MFA baru (belum aktif sampai kode pertama berhasil diverifikasi). */
export async function siapkanSecretMfa(): Promise<string> {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  return tx(u.id, async (db) => {
    const r = (await db.query("SELECT * FROM auth_mfa_saya()")).rows[0];
    if (!r) redirect("/masuk");
    if (r.mfa_aktif) redirect("/mfa");
    if (r.mfa_secret_enc) return dekripsi(r.mfa_secret_enc);
    const s = secretBaru();
    if (!(await db.query("SELECT auth_mfa_secret_baru($1) AS ok", [enkripsi(s)])).rows[0].ok) throw new Error("Secret MFA gagal disimpan.");
    return s;
  });
}

export async function aksiGantiPassword(_: StatusAksi, fd: FormData): Promise<StatusAksi> {
  const u = await penggunaSaatIni();
  if (!u) redirect("/masuk");
  const lama = String(fd.get("lama") ?? ""), baru = String(fd.get("baru") ?? ""), ulang = String(fd.get("ulang") ?? "");
  if (baru !== ulang) return { error: "Password baru dan ulangannya tidak sama." };
  const salah = cekPasswordBaru(baru, u.loginId);
  if (salah) return { error: salah };
  if (baru === lama) return { error: "Password baru harus berbeda dari password lama." };
  const meta = await metaPermintaan();
  const ok = await tx(u.id, async (db) => {
    const hash = (await db.query("SELECT auth_hash_saya() AS h")).rows[0].h as string | null;
    if (!hash || !(await cocokPassword(hash, lama))) {
      await audit(db, meta, { penggunaId: u.id, loginId: u.loginId, aksi: "auth.ganti_password", hasil: "DITOLAK" });
      return false;
    }
    await db.query("SELECT auth_ganti_password($1)", [await hashPassword(baru)]);
    await db.query("DELETE FROM sesi WHERE pengguna_id = $1 AND id <> $2", [u.id, u.sesiId]);
    await audit(db, meta, { penggunaId: u.id, loginId: u.loginId, aksi: "auth.ganti_password", hasil: "BERHASIL" });
    return true;
  });
  if (!ok) return { error: "Password lama salah." };
  redirect(wajibMfa(u.peran) && !u.mfaLolos ? (u.mfaAktif ? "/mfa" : "/mfa/atur") : "/?pesan=password");
}

export async function aksiKeluar(): Promise<void> {
  const u = await penggunaSaatIni();
  const meta = await metaPermintaan();
  if (u) await tx(u.id, (db) => audit(db, meta, { penggunaId: u.id, loginId: u.loginId, aksi: "auth.keluar" }));
  await hapusSesi();
  redirect("/masuk");
}

