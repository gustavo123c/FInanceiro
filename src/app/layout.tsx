import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Meus Gastos", template: "%s · Meus Gastos" },
  description: "Mande o print ou a planilha, o site organiza.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0f12" },
  ],
};

// Aplica tema, densidade e modo privacidade antes da primeira pintura (sem "piscar").
const PREFERENCIAS = `(function(){try{var d=document.documentElement,t=localStorage.getItem('tema')||'sistema';
var e=t==='sistema'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):(t==='claro'?'light':'dark');
d.dataset.theme=e;d.dataset.densidade=localStorage.getItem('densidade')||'confortavel';
if(localStorage.getItem('privado')==='1')d.dataset.privado='1';}catch(_){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCIAS }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
