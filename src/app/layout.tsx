import type { Metadata } from "next";
import "@/styles/xp/XP.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Armelin FC — Scout",
  description: "Banco de dados de adversários do Armelin FC",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body className="desktop">{children}</body>
    </html>
  );
}
