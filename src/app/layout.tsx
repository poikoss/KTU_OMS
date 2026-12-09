import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "remixicon/fonts/remixicon.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "KTU OMS", template: "%s · KTU OMS" },
  description: "Sistem operasional internal PT Karya Terang Utama",
  applicationName: "KTU OMS",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "KTU OMS", statusBarStyle: "black-translucent" },
  icons: { apple: "/brand/apple-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111316",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
