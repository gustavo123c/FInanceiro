import type { MetadataRoute } from "next";

/** Permite instalar o Saldo na tela inicial do celular, abrindo em tela cheia como um app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Saldo",
    short_name: "Saldo",
    description: "Seus gastos, entradas e o que está na espera.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      { src: "/icons/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Lançamentos", url: "/transacoes" },
      { name: "Na espera", url: "/transacoes?fila=espera" },
      { name: "Relatórios", url: "/resumo" },
    ],
  };
}
