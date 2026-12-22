import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { registrarErro } from "@/lib/seguranca";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";
import { ContadorEmMemoria, ipDoVisitante, LIMITES, type Escopo } from "@/lib/tentativas";

// Limite de tentativas de senha, código e cadastro: por aparelho e por conta. Fica no banco, porque o servidor da Vercel
// não tem memória entre requisições. Sem o CRON_SECRET (ou se o banco falhar), conta na memória deste servidor.
// Só hashes são gravados, nunca o endereço nem o nome da conta.

export function cliente() {
  return createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Em globalThis: o Next pode carregar este módulo mais de uma vez, e cada cópia teria a sua contagem.
const global = globalThis as { contadorDeTentativas?: ContadorEmMemoria };
const memoria = (global.contadorDeTentativas ??= new ContadorEmMemoria());
const resumo = (texto: string) => createHash("sha256").update(texto).digest("hex");

/**
 * Conta a tentativa antes de conferir a senha. `segundos` > 0: ainda precisa esperar (e nada foi contado).
 * Se a senha estiver certa, chame `acertou()`.
 */
export async function tentar(escopo: Escopo, conta?: string): Promise<{ segundos: number; acertou: () => Promise<void> }> {
  const aparelho = resumo(`${escopo}|${ipDoVisitante(await headers())}`);
  const daConta = conta ? resumo(`${escopo}|conta|${conta}`) : null;
  const chaves = [{ chave: aparelho, limite: LIMITES[escopo].aparelho }, ...(daConta ? [{ chave: daConta, limite: LIMITES[escopo].conta }] : [])];

  const segredo = process.env.CRON_SECRET;
  if (segredo) {
    const { data, error } = await cliente().rpc("login_tentar", {
      p_segredo: segredo,
      p_chaves: chaves.map((c) => c.chave),
      p_limites: chaves.map((c) => c.limite),
    });
    if (!error) {
      return {
        segundos: Number(data ?? 0),
        acertou: async () => void (await cliente().rpc("login_acertou", { p_segredo: segredo, p_aparelho: aparelho, p_conta: daConta ?? "" })),
      };
    }
    registrarErro("limite de tentativas", error);
  }
  return { segundos: memoria.tentar(chaves), acertou: async () => memoria.acertou(aparelho, daConta ?? "") };
}

/** "14 minutos", "1 minuto", "40 segundos" */
export function tempoDeEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} segundos`;
  const m = Math.ceil(segundos / 60);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}
