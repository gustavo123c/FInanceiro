// Regras puras do limite de tentativas (testadas em tentativas.test.ts). O banco repete a mesma regra em login_tentar.

export const JANELA_MS = 15 * 60 * 1000;

/** Erros aceitos em 15 minutos: por aparelho e, somando todos os aparelhos, por conta. */
export const LIMITES = {
  login: { aparelho: 8, conta: 20 },
  codigo: { aparelho: 8, conta: 10 },
  cadastro: { aparelho: 15, conta: 15 },
} as const;
export type Escopo = keyof typeof LIMITES;

/**
 * Endereço de quem está acessando, só de cabeçalhos que a hospedagem escreve. O começo de x-forwarded-for pode vir
 * do próprio visitante: no Render vale o cf-connecting-ip, que a borda deles sempre sobrescreve.
 */
export function ipDoVisitante(h: { get(nome: string): string | null }, ambiente: { RENDER?: string } = process.env as { RENDER?: string }): string {
  const primeiro = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = ambiente.RENDER ? (h.get("cf-connecting-ip") ?? primeiro) : (h.get("x-real-ip") ?? primeiro);
  return ip?.trim() || "sem-ip";
}

/** Contador na memória do servidor: usado quando falta o CRON_SECRET ou o banco não responde. Nunca fica sem limite. */
export class ContadorEmMemoria {
  private vezes = new Map<string, number[]>();

  /** Conta uma tentativa em cada chave e devolve 0, ou os segundos de espera (sem contar) se alguma passou do limite. */
  tentar(chaves: { chave: string; limite: number }[], agora = Date.now()): number {
    if (this.vezes.size > 5000) this.limpar(agora);
    let espera = 0;
    for (const { chave, limite } of chaves) {
      const recentes = (this.vezes.get(chave) ?? []).filter((t) => t > agora - JANELA_MS);
      if (recentes.length >= limite) espera = Math.max(espera, 1, Math.ceil((recentes.at(-1)! + JANELA_MS - agora) / 1000));
    }
    if (!espera) for (const { chave } of chaves) this.vezes.set(chave, [...(this.vezes.get(chave) ?? []).filter((t) => t > agora - JANELA_MS), agora]);
    return espera;
  }

  /** Acertou: zera a conta e devolve só esta tentativa do aparelho. */
  acertou(aparelho: string, conta: string) {
    this.vezes.delete(conta);
    this.vezes.set(aparelho, (this.vezes.get(aparelho) ?? []).slice(0, -1));
  }

  private limpar(agora: number) {
    for (const [chave, ts] of this.vezes) if (!ts.some((t) => t > agora - JANELA_MS)) this.vezes.delete(chave);
  }
}
