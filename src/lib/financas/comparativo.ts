// Cada categoria do mês comparada com a média dos meses anteriores.

export interface TotalCategoria {
  categoria: string;
  total: number;
}

export type Comparacao = { tipo: "nova" } | { tipo: "media"; media: number; variacao: number };

/**
 * `anteriores`: uma lista de totais por mês anterior. Meses sem nenhum gasto não entram na média
 * (conta nova, ou mês que você não usou o app). Sem nenhum mês para comparar, devolve um mapa vazio.
 */
export function compararCategorias(atual: TotalCategoria[], anteriores: TotalCategoria[][]): Map<string, Comparacao> {
  const meses = anteriores.filter((m) => m.some((c) => c.total > 0));
  const r = new Map<string, Comparacao>();
  if (!meses.length) return r;
  for (const c of atual) {
    const soma = meses.reduce((s, m) => s + (m.find((x) => x.categoria === c.categoria)?.total ?? 0), 0);
    const media = soma / meses.length;
    r.set(c.categoria, media > 0 ? { tipo: "media", media, variacao: (c.total - media) / media } : { tipo: "nova" });
  }
  return r;
}

/** Texto curto e tom: acima da média pede atenção; abaixo é bom sinal; perto (±10%) é neutro. */
export function rotuloComparacao(c: Comparacao): { texto: string; tom: "acima" | "abaixo" | "neutro" } {
  if (c.tipo === "nova") return { texto: "nova este mês", tom: "neutro" };
  const p = Math.round(Math.abs(c.variacao) * 100);
  if (Math.abs(c.variacao) < 0.1) return { texto: "na média", tom: "neutro" };
  if (c.variacao > 0)
    return {
      texto:
        p >= 100 ? `${c.variacao + 1 >= 10 ? Math.round(c.variacao + 1) : (c.variacao + 1).toFixed(1).replace(".", ",")}× a média` : `${p}% acima da média`,
      tom: "acima",
    };
  return { texto: `${p}% abaixo da média`, tom: "abaixo" };
}
