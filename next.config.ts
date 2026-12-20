import type { NextConfig } from "next";
import { cabecalhosSeguranca } from "./src/lib/seguranca";
import { SUPABASE_URL } from "./src/lib/supabase/config";

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // Imagem enxuta para Docker (ver Dockerfile).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Permite um build de produção sem apagar a pasta do servidor de desenvolvimento.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Voltar para uma tela aberta há pouco é instantâneo; salvar algo (server action) invalida e recarrega.
    staleTimes: { dynamic: 30 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: cabecalhosSeguranca({
          supabaseUrl: SUPABASE_URL,
          dev: process.env.NODE_ENV !== "production",
        }),
      },
      {
        // O navegador sempre confere se há versão nova do modo offline.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
