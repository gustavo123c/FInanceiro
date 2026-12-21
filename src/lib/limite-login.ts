import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";

// Limite de tentativas de login por aparelho (8 erros em 15 min → espera). Guardado no banco porque
// o servidor da Vercel não tem memória entre requisições. Só o hash do IP é gravado.

export function cliente() {
  return createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Na Vercel, x-real-ip / o 1º de x-forwarded-for vêm da própria plataforma (o visitante não consegue forjar). */
async function chaveDoAparelho(escopo: string): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "sem-ip";
  return createHash("sha256").update(`${escopo}|${ip}`).digest("hex");
}

/** Segundos de espera antes de poder tentar de novo (0 = liberado). Sem o segredo configurado, não limita. */
export async function esperaLogin(escopo: "login" | "codigo" | "cadastro" = "login"): Promise<{ segundos: number; chave: string }> {
  const chave = await chaveDoAparelho(escopo);
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return { segundos: 0, chave };
  const { data, error } = await cliente().rpc("login_espera", { p_segredo: segredo, p_chave: chave });
  return { segundos: error ? 0 : Number(data ?? 0), chave };
}

export async function anotarLogin(chave: string, ok: boolean) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return;
  await cliente().rpc("login_resultado", { p_segredo: segredo, p_chave: chave, p_ok: ok });
}

/** "14 minutos", "1 minuto", "40 segundos" */
export function tempoDeEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} segundos`;
  const m = Math.ceil(segundos / 60);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}
