import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const tokenAcak = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function kunci(): Buffer {
  const k = Buffer.from(process.env.MFA_ENC_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("MFA_ENC_KEY harus 32 byte (base64).");
  return k;
}

/** Enkripsi AES-256-GCM untuk secret MFA yang disimpan di database. */
export function enkripsi(teks: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", kunci(), iv);
  const isi = Buffer.concat([c.update(teks, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), isi.toString("base64")].join(".");
}

export function dekripsi(data: string): string {
  const [v, iv, tag, isi] = data.split(".");
  if (v !== "v1") throw new Error("Format data terenkripsi tidak dikenal");
  const d = createDecipheriv("aes-256-gcm", kunci(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(isi, "base64")), d.final()]).toString("utf8");
}
