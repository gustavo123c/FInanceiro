import type { Metadata, Viewport } from "next";
import { Geist_Mono, Instrument_Sans } from "next/font/google";
import { ENDERECO } from "@/lib/endereco";
import "./globals.css";

const textoSans = Instrument_Sans({ variable: "--font-texto", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(ENDERECO),
  title: { default: "Saldo", template: "%s · Saldo" },
  description: "Controle de gastos para você e para o seu negócio.",
  applicationName: "Saldo",
  // No iPhone: "Adicionar à Tela de Início" abre em tela cheia, com ícone próprio.
  appleWebApp: { capable: true, title: "Saldo", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#24170f" },
  ],
};

// Aplica tema, animações, densidade e modo privacidade antes da primeira pintura (sem "piscar").
const PREFERENCIAS = `(function(){try{var d=document.documentElement,t=localStorage.getItem('tema')||'sistema';
var e=t==='sistema'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):(t==='claro'?'light':'dark');
d.dataset.theme=e;var m=localStorage.getItem('movimento')||'sistema';
d.dataset.movimento=m==='reduzido'||(m==='sistema'&&matchMedia('(prefers-reduced-motion: reduce)').matches)?'reduzido':'completo';
d.dataset.densidade=localStorage.getItem('densidade')||'confortavel';
if(localStorage.getItem('privado')==='1')d.dataset.privado='1';}catch(_){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${textoSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCIAS }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
