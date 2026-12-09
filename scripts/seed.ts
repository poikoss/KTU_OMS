// Mengisi DATA SINTETIS untuk pengembangan dan uji. Tidak ada data asli KTU/IKN.
// Semua nama orang, vendor, site, dan nomor sengaja berlabel "Contoh"/"DEMO".
import { Client, type ClientConfig } from "pg";
import { hash } from "@node-rs/argon2";
import { Secret } from "otpauth";
import { enkripsi } from "../src/lib/kripto";
import { PERAN_FUNGSIONAL_DRAF } from "../src/lib/izin";

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const ARAHAN_AWAL =
  "Bangun aplikasi yang mudah dipakai di HP dan desktop. Tampilan terinspirasi Noisecore, tetapi dashboard harus sangat fungsional. " +
  "Pemindaian data harus akurat dan menyeluruh. Aplikasi harus menyajikan informasi rinci dalam format yang ringkas dan mudah dipahami. " +
  "Hindari alur kerja yang rumit dan tombol yang berlebihan. Kerahasiaan data sangat penting karena kebocoran data perusahaan bisa berakibat serius.";

/** Mengembalikan false bila database sudah berisi pengguna (seed dilewati). */
export async function seed(owner: string | ClientConfig, password = process.env.DEMO_PASSWORD): Promise<boolean> {
  // Data sintetis tidak pernah boleh masuk ke production.
  if (process.env.KTU_LINGKUNGAN === "production") throw new Error("Seed data sintetis ditolak di lingkungan production.");
  if (!password) throw new Error("DEMO_PASSWORD belum diatur");
  const db = new Client(typeof owner === "string" ? { connectionString: owner } : owner);
  await db.connect();
  try {
    if ((await db.query("SELECT count(*)::int AS n FROM pengguna")).rows[0].n > 0) return false;
    await db.query("BEGIN");
    const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
    const one = async (sql: string, p: unknown[] = []) => (await q(sql, p))[0];

    // Pengaturan & keputusan yang masih TERTUNDA
    const atur: [string, unknown, string, string][] = [
      ["stok_negatif", { mode: "TOLAK" }, "Q-INV-3", "Apakah barang keluar ditolak bila stok tidak cukup. Default sementara: tolak (arsitektur §6.4)."],
      ["penerimaan_po_masuk_stok", { aktif: false }, "Q-PO-5", "Apakah penerimaan barang dari PO otomatis menambah stok gudang. Default sementara: tidak (gudang tetap mencatat Barang Masuk seperti praktik sekarang)."],
      ["arahan_manajemen", { teks: ARAHAN_AWAL }, "PROJECT_SPEC", "Arahan Manajemen — Bang Heri. Diterjemahkan dari PROJECT_SPEC; bisa diubah manajemen yang berwenang."],
    ];
    for (const [k, v, ruj, ket] of atur) {
      await q("INSERT INTO pengaturan (kunci, nilai, status, rujukan, keterangan) VALUES ($1,$2,'SEMENTARA',$3,$4)", [k, JSON.stringify(v), ruj, ket]);
    }

    for (const p of PERAN_FUNGSIONAL_DRAF) {
      await q("INSERT INTO peran_fungsional (kode, nama, deskripsi, izin) VALUES ($1,$2,$3,$4)", [p.kode, p.nama, p.deskripsi, p.izin]);
    }

    const sPusat = (await one("INSERT INTO site (kode, nama) VALUES ('PUSAT','Kantor & Gudang Pusat (Contoh)') RETURNING id")).id;
    const sUtara = (await one("INSERT INTO site (kode, nama) VALUES ('UTARA','Site Contoh Utara') RETURNING id")).id;
    const sSelatan = (await one("INSERT INTO site (kode, nama) VALUES ('SELATAN','Site Contoh Selatan') RETURNING id")).id;
    const gPusat = (await one("INSERT INTO gudang (site_id, kode, nama) VALUES ($1,'GDG-PUSAT','Gudang Pusat') RETURNING id", [sPusat])).id;
    const gUtara = (await one("INSERT INTO gudang (site_id, kode, nama) VALUES ($1,'GDG-UTARA','Gudang Site Utara') RETURNING id", [sUtara])).id;
    await q("INSERT INTO gudang (site_id, kode, nama) VALUES ($1,'GDG-SELATAN','Gudang Site Selatan')", [sSelatan]);

    const sat: Record<string, string> = {};
    for (const [k, n] of [["PCS", "Pieces"], ["UNIT", "Unit"], ["LTR", "Liter"], ["SET", "Set"], ["BOX", "Kotak"], ["KG", "Kilogram"], ["MTR", "Meter"], ["DRUM", "Drum"]]) {
      sat[k] = (await one("INSERT INTO satuan (kode, nama) VALUES ($1,$2) RETURNING id", [k, n])).id;
    }
    const kat: Record<string, string> = {};
    for (const n of ["Sparepart", "Oli & Pelumas", "Ban", "Filter", "Perlengkapan Safety", "Alat Kerja"]) {
      kat[n] = (await one("INSERT INTO kategori (nama) VALUES ($1) RETURNING id", [n])).id;
    }

    const barang: [string, string, string, string, number, number, number][] = [
      ["Filter oli contoh tipe A", "DEMO-FO-001", "Filter", "PCS", 5, 10, 40],
      ["Filter solar contoh tipe B", "DEMO-FS-002", "Filter", "PCS", 5, 10, 40],
      ["Filter udara contoh tipe C", "DEMO-FU-003", "Filter", "PCS", 2, 4, 20],
      ["Oli mesin contoh 15W-40", "DEMO-OM-010", "Oli & Pelumas", "LTR", 50, 100, 600],
      ["Grease contoh serbaguna", "DEMO-GR-011", "Oli & Pelumas", "KG", 10, 20, 100],
      ["Ban contoh 11.00-20", "DEMO-BN-020", "Ban", "UNIT", 2, 4, 16],
      ["Baut roda contoh M22", "DEMO-BT-030", "Sparepart", "PCS", 20, 40, 200],
      ["Kampas rem contoh set", "DEMO-KR-031", "Sparepart", "SET", 2, 4, 20],
      ["Selang hidrolik contoh 1/2\"", "DEMO-SH-032", "Sparepart", "MTR", 10, 20, 100],
      ["Sarung tangan kerja contoh", "DEMO-SF-040", "Perlengkapan Safety", "PCS", 20, 50, 300],
      ["Helm safety contoh", "DEMO-SF-041", "Perlengkapan Safety", "PCS", 5, 10, 50],
      ["Kunci torsi contoh 1/2\"", "DEMO-AK-050", "Alat Kerja", "UNIT", 1, 1, 4],
    ];
    const brg: string[] = [];
    let n = 0;
    for (const [nama, pn, k, s, mn, rop, mx] of barang) {
      const id = (await one(
        `INSERT INTO barang (kode, nama, part_number, merk, kategori_id, satuan_id, posisi_rak, batas_min, batas_rop, batas_max)
         VALUES ($1,$2,$3,'Merk Contoh',$4,$5,$6,$7,$8,$9) RETURNING id`,
        [`BRG-${String(++n).padStart(5, "0")}`, nama, pn, kat[k], sat[s], `R-${Math.ceil(n / 4)}-${n}`, mn, rop, mx])).id;
      brg.push(id);
      if (n <= 4) await q("INSERT INTO barang_kode_lama (barang_id, kode_lama, sumber, catatan) VALUES ($1,$2,'Workbook contoh','Pemetaan contoh')", [id, String(n).padStart(5, "0")]);
    }
    await q("INSERT INTO nomor_urut (jenis, tahun, terakhir) VALUES ('BRG', 0, $1)", [n]);

    for (const [i, nama] of ["Vendor Contoh Sejahtera", "Vendor Contoh Teknik Mandiri", "Vendor Contoh Ban Jaya"].entries()) {
      await q("INSERT INTO vendor (kode, nama, kontak) VALUES ($1,$2,'kontak contoh')", [`VND-${String(i + 1).padStart(5, "0")}`, nama]);
    }
    await q("INSERT INTO nomor_urut (jenis, tahun, terakhir) VALUES ('VND', 0, 3)");

    const kr: Record<string, string> = {};
    const karyawan: [string, string, string, string][] = [
      ["DEMO-0001", "Admin Contoh", "Staf Admin", sPusat], ["DEMO-0002", "Manajer Contoh", "Manajer Operasional", sPusat],
      ["DEMO-0003", "Petugas Gudang Contoh", "Logistik", sPusat], ["DEMO-0004", "PIC Site Contoh", "PIC Site", sUtara],
      ["DEMO-0005", "Purchasing Contoh", "Purchasing", sPusat], ["DEMO-0006", "Timekeeper Contoh", "Pengawas", sUtara],
      ["DEMO-0007", "HR Contoh", "Staf HR", sPusat], ["DEMO-0101", "Driver Contoh Satu", "Driver", sUtara],
      ["DEMO-0102", "Driver Contoh Dua", "Driver", sUtara], ["DEMO-0103", "Driver Contoh Tiga", "Driver", sSelatan],
    ];
    for (const [no, nama, jab, site] of karyawan) {
      kr[no] = (await one(
        "INSERT INTO karyawan (nomor_karyawan, nama, jabatan, site_id, status_kepegawaian, tanggal_masuk) VALUES ($1,$2,$3,$4,'Contoh','2024-01-15') RETURNING id",
        [no, nama, jab, site])).id;
    }
    await q(`INSERT INTO karyawan_pribadi (karyawan_id, nik, alamat, tempat_lahir, tanggal_lahir, bank, no_rekening, no_bpjs_tk)
             VALUES ($1,'0000000000000101','Alamat contoh No. 1','Kota Contoh','1990-01-01','Bank Contoh','0000111122','0000000001')`, [kr["DEMO-0101"]]);

    const pwHash = await hash(password, ARGON);
    const akun: [string, string, string, string | null][] = [
      ["admin.demo", "Admin Contoh", "ADMIN", "DEMO-0001"], ["manajemen.demo", "Manajer Contoh", "MANAJEMEN", "DEMO-0002"],
      ["gudang.demo", "Petugas Gudang Contoh", "KARYAWAN", "DEMO-0003"], ["site.demo", "PIC Site Contoh", "KARYAWAN", "DEMO-0004"],
      ["beli.demo", "Purchasing Contoh", "KARYAWAN", "DEMO-0005"], ["timekeeper.demo", "Timekeeper Contoh", "KARYAWAN", "DEMO-0006"],
      ["hr.demo", "HR Contoh", "KARYAWAN", "DEMO-0007"],
    ];
    const u: Record<string, string> = {};
    for (const [login, nama, peran, no] of akun) {
      const mfa = peran !== "KARYAWAN" ? new Secret({ size: 20 }).base32 : null;
      u[login] = (await one(
        `INSERT INTO pengguna (login_id, nama_tampil, karyawan_id, peran_dasar, password_hash, wajib_ganti_password, mfa_secret_enc, mfa_aktif)
         VALUES ($1,$2,$3,$4,$5,false,$6,$7) RETURNING id`,
        [login, nama, no ? kr[no] : null, peran, pwHash, mfa ? enkripsi(mfa) : null, !!mfa])).id;
    }
    const peran: [string, string, string | null, string | null][] = [
      ["gudang.demo", "LOGISTIK_GUDANG", null, gPusat],
      ["site.demo", "PIC_SITE", sUtara, null],
      ["beli.demo", "PURCHASING", null, null],
      ["timekeeper.demo", "TIMEKEEPER", sUtara, null],
      ["hr.demo", "HR_PAYROLL", null, null],
    ];
    for (const [login, kode, site, gudang] of peran) {
      await q("INSERT INTO pengguna_peran (pengguna_id, peran_kode, site_id, gudang_id, dibuat_oleh) VALUES ($1,$2,$3,$4,$5)", [u[login], kode, site, gudang, u["admin.demo"]]);
    }
    // Contoh penugasan persetujuan untuk akun demo manajemen (siapa yang sebenarnya TERTUNDA).
    for (const j of ["PR", "PO", "KOREKSI_STOK", "RETUR", "FAKTUR", "NOTA", "ATURAN", "KOREKSI_RITASE", "TUTUP_PERIODE"]) {
      await q("INSERT INTO penugasan_persetujuan (pengguna_id, jenis_dokumen, dibuat_oleh) VALUES ($1,$2,$3)", [u["manajemen.demo"], j, u["admin.demo"]]);
    }

    // Saldo awal contoh di Gudang Pusat dan Gudang Utara.
    let m = 0;
    const awal = [24, 20, 8, 300, 40, 6, 120, 10, 60, 150, 30, 2];
    for (const [i, id] of brg.entries()) {
      await q(`INSERT INTO stok_mutasi (nomor, jenis, sumber, gudang_id, barang_id, qty, tanggal, ref_tipe, keterangan, dibuat_oleh)
               VALUES ($1,'MASUK','MANUAL',$2,$3,$4, current_date - 20, 'SALDO_AWAL_CONTOH', 'Saldo awal contoh (data sintetis)', $5)`,
        [`SA-CONTOH/${++m}`, gPusat, id, awal[i], u["admin.demo"]]);
      if (i % 3 === 0) {
        await q(`INSERT INTO stok_mutasi (nomor, jenis, sumber, gudang_id, barang_id, qty, tanggal, ref_tipe, keterangan, dibuat_oleh)
                 VALUES ($1,'MASUK','MANUAL',$2,$3,$4, current_date - 20, 'SALDO_AWAL_CONTOH', 'Saldo awal contoh (data sintetis)', $5)`,
          [`SA-CONTOH/${++m}`, gUtara, id, Math.max(1, Math.floor(awal[i] / 4)), u["admin.demo"]]);
      }
    }

    // Satu permintaan barang contoh dari site utara yang menunggu persetujuan.
    const pr = (await one(`INSERT INTO pr (nomor, site_id, tanggal, keperluan, dibuat_oleh) VALUES ('PR-CONTOH-00001',$1,current_date - 1,'Contoh: perawatan rutin unit',$2) RETURNING id`, [sUtara, u["site.demo"]])).id;
    await q(`INSERT INTO pr_baris (pr_id, barang_id, deskripsi, part_number, satuan, qty) VALUES ($1,$2,'Filter oli contoh tipe A','DEMO-FO-001','PCS',6), ($1,$3,'Oli mesin contoh 15W-40','DEMO-OM-010','LTR',40)`, [pr, brg[0], brg[3]]);
    await q("INSERT INTO persetujuan (jenis_dokumen, dokumen_id, aksi, oleh) VALUES ('PR',$1,'AJUKAN',$2)", [pr, u["site.demo"]]);

    await q("INSERT INTO audit_log (aksi, entitas, hasil, alasan) VALUES ('sistem.seed', 'database', 'BERHASIL', 'Data sintetis untuk pengembangan')");
    await db.query("COMMIT");
    return true;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await db.end();
  }
}
