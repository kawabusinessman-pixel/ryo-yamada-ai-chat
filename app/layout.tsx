import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ryo Yamada — AI Chat",
  description: "Temani harimu dengan Ryo Yamada. Chat santai, simpan percakapanmu, dan lanjutkan kapan saja.",
  applicationName: "Ryo Yamada AI Chat"
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#080b13" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}