import { NextResponse, type NextRequest } from "next/server";
import { gerbangAktif, periksaGerbang } from "@/lib/gerbang";

// Content Security Policy dengan nonce acak per permintaan: hanya skrip milik
// aplikasi yang boleh berjalan; tidak ada CDN atau skrip pihak ketiga.
export async function proxy(request: NextRequest) {
  // Staging: gerbang akses dulu (gagal-tertutup), dan jangan diindeks mesin pencari.
  const staging = gerbangAktif(process.env);
  if (staging) {
    const g = await periksaGerbang(request.headers.get("authorization"), process.env);
    if (!g.lolos) {
      return new NextResponse(g.pesan, {
        status: g.status,
        headers: {
          "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
          ...(g.status === 401 ? { "WWW-Authenticate": 'Basic realm="KTU OMS Staging", charset="UTF-8"' } : {}),
        },
      });
    }
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  const reqHeaders = new Headers(request.headers);
  reqHeaders.set("x-nonce", nonce);
  reqHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: reqHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  if (staging) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

// Permintaan prefetch TIDAK dikecualikan: header prefetch bisa dipalsukan, sehingga pengecualian
// akan membuka jalan pintas melewati gerbang staging. Aset statis publik tidak berisi data.
export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|icon.png|manifest.webmanifest).*)"],
};
