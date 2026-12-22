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
  const csp = [
    "default-src 'self'",
    // 'unsafe-inline': script do tema no <head> e os scripts de hidratação do Next.
    `script-src 'self' 'unsafe-inline'${opcoes.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // O endereço do Supabase entra por causa do ambiente local, que é http.
    `img-src 'self' data: blob: https:${supabase.startsWith("http:") ? ` ${supabase}` : ""}`,
    "font-src 'self' data:",
    // O navegador só conversa com o próprio site: o Supabase é chamado pelo servidor (a sessão fica em cookie httpOnly).
    // Única exceção: enviar anexos para um endereço que o servidor assinou.
    `connect-src 'self'${supabase ? ` ${supabase}/storage/v1/object/upload/sign/` : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    // O login com Google sai do formulário para o Supabase e depois para o Google.
    `form-action 'self' ${supabase} https://accounts.google.com`.trim(),
    // Com o Supabase local (http, no Docker), forçar https impediria o navegador de abrir os anexos.
    ...(opcoes.dev || supabase.startsWith("http:") ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  const lista = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Microfone só para o próprio site (lançar por voz); o resto, desligado.
    { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
  if (!opcoes.dev) lista.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  return lista;
}

/**
 * Opções do cookie de sessão: httpOnly (um script injetado não consegue ler a sessão), SameSite=Lax
 * e Secure em produção. Nenhum código do navegador usa o Supabase direto, então nada precisa ler o cookie.
 */
export function cookieSeguro<T extends object>(opcoes: T | undefined, producao = process.env.NODE_ENV === "production") {
  return { ...opcoes, httpOnly: true, sameSite: "lax" as const, secure: producao, path: "/" };
}

/**
 * O endereço é de um serviço de notificação de navegador (Chrome, Firefox, Safari, Edge)? O servidor envia pedidos para ele,
 * então nunca pode ser um endereço qualquer. O banco repete a lista em registrar_inscricao_push.
 */
export function servicoDePush(endereco: string): boolean {
  return /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)\//.test(
    endereco,
  );
}

/** Erro com mensagem feita para a pessoa ler. Qualquer outro erro vira uma mensagem genérica. */
export class ErroVisivel extends Error {}

/** Mensagem que pode ir para o navegador: a do ErroVisivel ou a genérica (o detalhe fica só no log do servidor). */
export function mensagemSegura(e: unknown, generica: string): string {
  if (e instanceof ErroVisivel) return e.message;
  registrarErro("ação", e);
  return generica;
}

/** As nossas funções SQL recusam com P0001 e uma frase feita para a pessoa ler (ex.: limite do plano). O resto fica genérico. */
export function erroDoBanco(error: { code?: string; message?: string } | null | undefined, generica: string): string {
  return error?.code === "P0001" && error.message ? error.message : generica;
}

/**
 * Texto de um erro sem os dados que vieram nele. Erros do Postgres repetem valores da linha (no detalhe e entre aspas
 * na mensagem): descrição de extrato, número de conta, CPF. O log fica com o código, a mensagem sem os valores e os
 * nomes de restrições e colunas, que ajudam a achar o problema.
 */
export function erroSemDados(e: unknown): string {
  const limpar = (s: string) =>
    s
      .replace(/"([^"]*)"/g, (_, x: string) => (/^[a-z_][a-z0-9_.]*$/i.test(x) ? `"${x}"` : '"…"'))
      .replace(/'[^']*'/g, "'…'")
      .replace(/=\([^)]*\)/g, "=(…)")
      .replace(/\d{4,}/g, "…")
      .slice(0, 300);
  if (e && typeof e === "object") {
    const { code, message, name } = e as { code?: unknown; message?: unknown; name?: unknown };
    const partes = [
      typeof name === "string" && name !== "Error" ? name : "",
      typeof code === "string" ? code : "",
      typeof message === "string" ? limpar(message) : "",
    ];
    return partes.filter(Boolean).join(" ") || "erro sem mensagem";
  }
  return typeof e === "string" ? limpar(e) : "erro sem mensagem";
}

/** O único jeito de registrar erro no servidor: nunca o objeto inteiro, que pode trazer dados do extrato ou documentos. */
export function registrarErro(onde: string, e: unknown) {
  console.error(`[${onde}] ${erroSemDados(e)}`);
}
