import type { Metadata, Viewport } from "next";
import { Noto_Sans_SC, Silkscreen, Space_Grotesk } from "next/font/google";
import { FxWire } from "@/components/FxWire";
import "./globals.css";

const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-grotesk" });
const pixel = Silkscreen({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-pixel-face" });
// CJK: served as unicode-range slices, so only the characters on the page are downloaded
const sc = Noto_Sans_SC({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-sc", preload: false });

export const metadata: Metadata = { title: "升 Arise — HSK 4", description: "Latihan HSK 4: flashcard, reading, writing" };
export const viewport: Viewport = { themeColor: "#ffb2d1", width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false }; // app-like: no pinch zoom

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${grotesk.variable} ${pixel.variable} ${sc.variable}`}>
      <body>{children}<FxWire /></body>
    </html>
  );
}
