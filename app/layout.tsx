import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import "./globals.css";
import Retorno from "@/components/Retorno";
import RegistrarServiceWorker from "@/components/RegistrarServiceWorker";
import { SCRIPT_TEMA } from "@/lib/tema";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-montserrat", display: "swap" });

export const metadata: Metadata = {
  title: "ILPI",
  description: "Tarefas, residentes e equipe da ILPI",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ILPI", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#021b37" },
    { media: "(prefers-color-scheme: dark)", color: "#021428" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${inter.variable} ${montserrat.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body>
        <Retorno />
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
