import type { MetadataRoute } from "next";

// Aplikasi web yang bisa dipasang di layar utama HP (tanpa mode offline untuk MVP).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KTU Operations Management System",
    short_name: "KTU OMS",
    start_url: "/",
    display: "standalone",
    background_color: "#111316",
    theme_color: "#111316",
    lang: "id",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
