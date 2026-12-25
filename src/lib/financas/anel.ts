export type ChaveDoMes = "saldo" | "entradas" | "saidas" | "investido";
export type TotaisDoMes = Record<ChaveDoMes, number>;

export interface ArcosDoMes {
  /** Fatias na ordem do anel, em fração da volta (somam 1, ou 0 em um mês vazio). */
  partes: { chave: "saidas" | "investido" | "saldo"; fracao: number }[];
  /** Até onde da volta vai o que entrou: 1 quando sobrou, menos quando faltou. */
  entrou: number;
  /** Centavos gastos e investidos além do que entrou. */
  falta: number;
}

/** A volta inteira é o maior entre o que entrou e o que saiu. Estorno maior que o gasto conta como gasto zero. */
export function arcosDoMes({ entradas, saidas, investido }: TotaisDoMes): ArcosDoMes {
  const e = Math.max(0, entradas);
  const s = Math.max(0, saidas);
  const i = Math.max(0, investido);
  const total = Math.max(e, s + i);
  const fracao = (v: number) => (total > 0 ? v / total : 0);
  return {
    partes: [
      { chave: "saidas", fracao: fracao(s) },
      { chave: "investido", fracao: fracao(i) },
      { chave: "saldo", fracao: fracao(Math.max(0, e - s - i)) },
    ],
    entrou: fracao(e),
    falta: Math.max(0, s + i - e),
  };
}
