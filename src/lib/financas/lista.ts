// As regras da lista de lançamentos: o que passa nos filtros, quanto soma e como se divide em dias. Sem tela e sem banco.
import type { TransacaoVista } from "../tipos-app";
import { contaComoSaida } from "./calculos";
import { NENHUM } from "./recorte";
import { normalizar } from "./texto";
import { FORMAS_PAGAMENTO, type ModoCartao } from "./tipos";

export const SEM_CATEGORIA = "Sem categoria";
export const NINGUEM = "ninguem";

/** As marcas de cada filtro, em texto. Grupo vazio ou ausente: não filtra. */
export type Marcas = Partial<Record<Grupo, ReadonlySet<string>>>;
export type Grupo = "tipo" | "categoria" | "pessoa" | "conta" | "status" | "conferido" | "prioridade" | "responsavel" | "empreendimento" | "centro";

export interface Filtros {
  busca: string;
  marcas: Marcas;
  minimo: number | null;
  maximo: number | null;
}

/** O que cada lançamento tem em cada grupo; null nunca passa quando o grupo está em uso. */
const VALOR: Record<Grupo, (t: TransacaoVista) => string | null> = {
  tipo: (t) => t.tipo,
  categoria: (t) => (t.tipo === "saida" ? (t.categoria ?? SEM_CATEGORIA) : null),
  pessoa: (t) => t.pessoa ?? null,
  conta: (t) => t.contaId ?? null,
  status: (t) => t.status,
  conferido: (t) => (t.conferido ? "sim" : "nao"),
  prioridade: (t) => t.prioridade,
  responsavel: (t) => t.responsavelId ?? NINGUEM,
  empreendimento: (t) => t.empreendimentoId ?? NENHUM,
  centro: (t) => t.centroCustoId ?? NENHUM,
};
const GRUPOS = Object.keys(VALOR) as Grupo[];

const textoDeBusca = (t: TransacaoVista) =>
  normalizar(
    [
      t.descricao,
      t.categoria,
      t.pessoa,
      t.empreendimento,
      t.centroCusto,
      t.observacao,
      t.formaPagamento && FORMAS_PAGAMENTO[t.formaPagamento],
      (t.valorCentavos / 100).toFixed(2).replace(".", ","),
    ]
      .filter(Boolean)
      .join(" "),
  );

export function filtrarLista(lista: TransacaoVista[], f: Filtros): TransacaoVista[] {
  const palavras = normalizar(f.busca).split(" ").filter(Boolean);
  const emUso = GRUPOS.filter((g) => f.marcas[g]?.size);
  const pediuStatus = !!f.marcas.status?.size;
  return lista.filter((t) => {
    // Cancelado só aparece quando a pessoa pede pelo filtro de status.
    if (!pediuStatus && t.status === "cancelado") return false;
    if (f.minimo !== null && t.valorCentavos < f.minimo) return false;
    if (f.maximo !== null && t.valorCentavos > f.maximo) return false;
    for (const g of emUso) {
      const v = VALOR[g](t);
      if (v === null || !f.marcas[g]!.has(v)) return false;
    }
    if (!palavras.length) return true;
    const alvo = textoDeBusca(t);
    return palavras.every((p) => alvo.includes(p));
  });
}

export function totaisDaLista(lista: TransacaoVista[], modo: ModoCartao): { entradas: number; gastos: number } {
  let entradas = 0;
  let gastos = 0;
  for (const t of lista) {
    if (t.status === "cancelado") continue;
    if (t.tipo === "entrada") entradas += t.valorCentavos;
    else if (t.tipo === "saida" && contaComoSaida(t, modo)) gastos += t.valorCentavos;
  }
  return { entradas, gastos };
}

/** Efeito no saldo do dia: entradas somam; gastos e investimentos subtraem; transferências e cancelados não mexem. */
export function efeitoNoSaldo(t: TransacaoVista, modo: ModoCartao): number {
  if (t.status === "cancelado") return 0;
  if (t.tipo === "entrada") return t.valorCentavos;
  if (t.tipo === "investimento") return -t.valorCentavos;
  if (t.tipo === "saida" && contaComoSaida(t, modo)) return -t.valorCentavos;
  return 0;
}

export function agruparPorDia(ts: TransacaoVista[]) {
  const grupos: { dia: string | null; itens: TransacaoVista[] }[] = [];
  for (const t of ts) {
    const g = grupos[grupos.length - 1];
    if (g && g.dia === t.data) g.itens.push(t);
    else grupos.push({ dia: t.data, itens: [t] });
  }
  return grupos;
}
