import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { SoundBridge } from "@/components/SoundBridge";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
});

const body = Source_Sans_3({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Komşudan — bırak, işlensin, al",
  description:
    "Çukurambar pilotu. Çamaşır ve ütüyü eve girmeden yakındaki komşuya bırak.",
  applicationName: "Komşudan",
  appleWebApp: {
    capable: true,
    title: "Komşudan",
    // "black-translucent" beyaz saat/pil yazısını krem zeminde okunmaz yapıyordu (iOS ana ekran uygulaması).
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1a6b63",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // src/proxy.ts her istekte nonce üretir (CSP). Next kendi script'lerine ekler; tema script'ine biz ekleriz.
  // headers() okuması sayfaları dinamik yapar: statik HTML'de nonce olamaz.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="tr"
      className={`${display.variable} ${body.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <SoundBridge />
        {children}
      </body>
    </html>
  );
}
