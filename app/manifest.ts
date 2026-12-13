import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Monokrom Hair Studio",
    short_name: "Monokrom",
    description: "Sistem Reservasi & Manajemen Monokrom Hair Studio Karawang",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      {
        src: "/images/monokromlogo.jpeg",
        sizes: "192x192",
        type: "image/jpeg",
        purpose: "any",
      },
      {
        src: "/images/monokromlogo.jpeg",
        sizes: "512x512",
        type: "image/jpeg",
        purpose: "any",
      },
      {
        src: "/images/monokromlogo.jpeg",
        sizes: "512x512",
        type: "image/jpeg",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Admin & Kasir POS",
        short_name: "Admin POS",
        url: "/admin",
      },
      {
        name: "Halaman Booking",
        short_name: "Booking",
        url: "/",
      },
    ],
  };
}
