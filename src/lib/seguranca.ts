// Funções puras de segurança, usadas pelo servidor e testadas em seguranca.test.ts.

const BARRA_INVERTIDA = 92;

/**
 * Caminho interno seguro para redirecionar depois do login.
 * Recusa URLs absolutas, "//outro-site", "/\outro-site" e caracteres de controle
 * (os navegadores tratam "\" como "/"), evitando redirecionamento aberto.
 */
export function destinoSeguro(proximo: string | null | undefined, padrao = "/"): string {
  if (!proximo) return padrao;
  if (!proximo.startsWith("/")) return padrao;
  if (proximo.startsWith("//")) return padrao;
  // Barra invertida ou caracteres de controle (tab, quebra de linha...) em qualquer posição.
  for (const c of proximo) {
    const codigo = c.charCodeAt(0);
    if (codigo < 32 || codigo === BARRA_INVERTIDA) return padrao;
  }
  return proximo;
}

/** Cabeçalhos HTTP de segurança aplicados a todas as respostas (next.config.ts). */
export function cabecalhosSeguranca(opcoes: { supabaseUrl?: string; dev?: boolean }) {
  const supabase = opcoes.supabaseUrl ? new URL(opcoes.supabaseUrl).origin : "";
  const supabaseWs = supabase.replace(/^http/, "ws");
  const csp = [
    "default-src 'self'",
    // 'unsafe-inline': script do tema no <head> e os scripts de hidratação do Next.
    `script-src 'self' 'unsafe-inline'${opcoes.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${supabaseWs}`.trim(),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    // O login com Google sai do formulário para o Supabase e depois para o Google.
    `form-action 'self' ${supabase} https://accounts.google.com`.trim(),
  ].join("; ");
  const lista = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (!opcoes.dev) lista.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  return lista;
}
