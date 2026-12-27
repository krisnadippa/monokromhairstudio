import type { Metadata, Viewport } from "next";
import "./globals.css";
import SmoothScroll from "@/components/SmoothScroll";
import PwaInstallPrompt from "@/components/PwaInstallPrompt";

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "Monokrom Hair Studio — Karawang",
  description: "Editorial Hair Artistry • Contemporary Aesthetics. Booking & Layanan Resmi Monokrom Hair Studio Karawang (Syeh Quro & Telukjambe).",
  metadataBase: new URL("https://monokromhairstudio.com"),
  applicationName: "Monokrom Hair Studio",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Monokrom",
  },
  icons: {
    icon: [
      { url: "/images/monokromlogo.jpeg", type: "image/jpeg" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/images/monokromlogo.jpeg",
    apple: [
      { url: "/images/monokromlogo.jpeg", sizes: "180x180", type: "image/jpeg" },
    ],
  },
  openGraph: {
    title: "Monokrom Hair Studio — Karawang",
    description: "Editorial Hair Artistry • Contemporary Aesthetics. Booking & Layanan Resmi Monokrom Hair Studio Karawang (Syeh Quro & Telukjambe).",
    url: "https://monokromhairstudio.com",
    siteName: "MONOKROM HAIR STUDIO",
    images: [
      {
        url: "/images/monokromlogo.jpeg",
        width: 750,
        height: 750,
        alt: "Monokrom Hair Studio Logo",
      },
    ],
    locale: "id_ID",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Monokrom Hair Studio — Karawang",
    description: "Editorial Hair Artistry • Contemporary Aesthetics. Booking & Layanan Resmi Monokrom Hair Studio Karawang (Syeh Quro & Telukjambe).",
    images: ["/images/monokromlogo.jpeg"],
  },
  other: {
    google: "notranslate",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" translate="no" className="h-full antialiased notranslate">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
        {/* Fallback explicit link tags for all browser tabs and mobile devices */}
        <link rel="icon" href="/images/monokromlogo.jpeg" type="image/jpeg" />
        <link rel="apple-touch-icon" href="/images/monokromlogo.jpeg" />
      </head>
      <body className="min-h-full flex flex-col bg-white text-zinc-900 font-sans selection:bg-zinc-900 selection:text-white antialiased overflow-x-clip">
        <SmoothScroll />
        <PwaInstallPrompt />
        {children}
      </body>
    </html>
  );
}
