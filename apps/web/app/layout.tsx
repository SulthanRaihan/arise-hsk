import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Noto_Sans_SC, Plus_Jakarta_Sans, Silkscreen } from "next/font/google";
import { FxWire } from "@/components/FxWire";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-jakarta" });
const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-display" });
const pixel = Silkscreen({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-pixel-face" });
// pixel face: only the logo wordmark
// CJK: served as unicode-range slices, so only the characters on the page are downloaded
const sc = Noto_Sans_SC({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-sc", preload: false });

export const metadata: Metadata = { title: "升 Arise — HSK 4", description: "Latihan HSK 4: flashcard, reading, writing" };
export const viewport: Viewport = { themeColor: "#f6f0e4", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${jakarta.variable} ${display.variable} ${pixel.variable} ${sc.variable}`}>
      <body>{children}<FxWire /></body>
    </html>
  );
}
