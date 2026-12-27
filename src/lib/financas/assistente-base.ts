// Assistente: tipos, contas e formatos que todas as respostas usam.
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, contaComoSaida, filtrarPeriodo } from "./calculos";
import { formatarBRL } from "./dinheiro";
import { formatarData } from "./datas";
import type { MetaDoMes } from "./metas";
import type { Cartao } from "./cartao";
import type { Cofrinho } from "./cofrinhos";
import { diasNoMes, nomeMes } from "./periodo";
import { type RecorrenciaSimples } from "./assinaturas";
import { type Projecao, type RecorrenciaBase } from "./projecao";
import { assunto, type Assunto } from "./assistente-assunto";
import { periodoDaPergunta, type Periodo } from "./assistente-periodo";

/** Linha de um gráfico de barras pequeno na resposta. */
export interface Barra {
  nome: string;
  valor: number; // centavos
  detalhe?: string;
}

export interface LancamentoCitado {
  id: string;
  data: string | null;
  descricao: string;
  categoria: string | null;
  tipo: Movimento["tipo"];
  valorCentavos: number;
}

export interface Resposta {
  texto: string;
  itens?: string[];
  barras?: Barra[];
  lancamentos?: LancamentoCitado[];
  /** Abre a tela de lançamentos já filtrada. */
  link?: { href: string; rotulo: string };
  /** Próximas perguntas que fazem sentido depois desta. */
  sugestoes?: string[];
  /** Datas usadas na conta ("01/12/2026 a 12/12/2026"), para conferir. */
  periodo?: string;
}

/** Conta em aberto (ainda não paga), com ou sem vencimento. */
export interface ContaAberta {
  id: string;
  descricao: string;
  valorCentavos: number;
  vencimento: string | null;
  pessoa?: string | null;
}

export interface DadosAssistente {
  movs: Movimento[]; // com data e já pagos (desde janeiro do ano passado)
  espera: Movimento[]; // "Na espera"
  recorrencias: (RecorrenciaSimples & Partial<RecorrenciaBase>)[];
  projecao: Projecao | null;
  hoje: string;
  modo: ModoCartao;
  aPagar?: ContaAberta[];
  aReceber?: ContaAberta[];
  /** Com data até hoje, mas em aberto: não entram nas somas, e a resposta avisa. */
  naoPagos?: Movimento[];
  /** Só vêm quando a pergunta fala delas. */
  contas?: { nome: string; tipo: string; saldo: number; saldoConhecido: boolean }[];
  cofrinhos?: (Cofrinho & { guardado: number })[];
  cartao?: Cartao;
  metas?: Pick<MetaDoMes, "nome" | "tipo" | "valorCentavos" | "atual">[];
}

export const brl = (c: number) => formatarBRL(c);
export const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const vezes = (n: number) => `${n} ${n === 1 ? "vez" : "vezes"}`;
export const soma = (l: { valorCentavos: number }[]) => l.reduce((s, m) => s + m.valorCentavos, 0);
export const diaMes = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
export const porCento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Link para os lançamentos, quando o período cabe num mês só (a tela mostra um mês por vez). */
export function linkLancamentos(per: Periodo, alvo: Assunto | null): Resposta["link"] {
  const mes = per.inicio.slice(0, 7);
  if (mes !== per.fim.slice(0, 7) || alvo?.termo.startsWith("no ")) return undefined;
  const q = new URLSearchParams({ mes });
  if (alvo) q.set("q", alvo.nome);
  return { href: `/transacoes?${q}`, rotulo: "Ver lançamentos" };
}

export const citar = (l: Movimento[]): LancamentoCitado[] =>
  l.map((m) => ({ id: m.id, data: m.data, descricao: m.descricao, categoria: m.categoria ?? null, tipo: m.tipo, valorCentavos: m.valorCentavos }));

export const maisNovos = (l: Movimento[]) => [...l].sort((a, b) => b.data!.localeCompare(a.data!));

export const lista = (nomes: string[], liga = "e") => (nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} ${liga} ${nomes.at(-1)}` : (nomes[0] ?? ""));

/** Do dia 1 até o mesmo dia de hoje, em outro mês (para comparar um mês pela metade com justiça). */
export function mesmosDias(mes: string, hoje: string): { inicio: string; fim: string } {
  const dia = Math.min(Number(hoje.slice(8)), diasNoMes(mes));
  return { inicio: `${mes}-01`, fim: `${mes}-${String(dia).padStart(2, "0")}` };
}

/** Tudo o que as respostas usam, calculado uma vez por pergunta. */
export function montarContexto(p: string, d: DadosAssistente) {
  const hoje = d.hoje;
  const mesAtual = hoje.slice(0, 7);
  const nomeAtual = nomeMes(mesAtual).toLowerCase();
  const per = periodoDaPergunta(p, hoje);
  const fimReal = per.fim > hoje ? hoje : per.fim;
  const datas = per.inicio === fimReal ? formatarData(per.inicio) : `${formatarData(per.inicio)} a ${formatarData(fimReal)}`;
  const doPer = filtrarPeriodo(d.movs, per.inicio, per.fim);
  const r = calcularResumo(doPer, d.modo);
  const saidasDe = (l: Movimento[]) => l.filter((m) => contaComoSaida(m, d.modo));
  const alvoGasto = () =>
    assunto(
      p,
      d.movs.filter((m) => m.tipo === "saida"),
    );
  const barrasDe = (n: number) => r.porCategoria.slice(0, n).map((c) => ({ nome: c.categoria, valor: c.total, detalhe: `${porCento(c.total, r.saidas)}%` }));
  const pj = d.projecao;
  /** "Gastei mais do que ganhei?" */
  const ganhoContraGasto = /(mais|menos) (do )?que (eu )?(ganh|receb|entr)/.test(p);
  return { p, d, hoje, mesAtual, nomeAtual, per, datas, doPer, r, saidasDe, alvoGasto, barrasDe, pj, ganhoContraGasto };
}
export type Contexto = ReturnType<typeof montarContexto>;
