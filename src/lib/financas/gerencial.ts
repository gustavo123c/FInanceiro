// Regras do módulo financeiro: situação das contas, realizado e previsto, fluxo de caixa e totais por grupo.
// O painel, os relatórios e o CSV usam só estas funções: por isso os números batem para os mesmos filtros.
import type { ContaComSaldo, StatusLancamento, TransacaoVista } from "@/lib/tipos-app";
import { contaComoSaida } from "./calculos";
import { efeitoNaConta } from "./conciliacao";
import { diaDaSemana, fimDoMes, somarDias } from "./datas";
import { mesCurto } from "./periodo";
import { NENHUM, type Recorte } from "./recorte";
import type { ModoCartao } from "./tipos";

export type Situacao = "aberta" | "paga" | "vencida" | "cancelada";
export const SITUACOES: Situacao[] = ["aberta", "vencida", "paga", "cancelada"];
export const STATUS_ABERTOS: StatusLancamento[] = ["pendente", "em_revisao", "aprovado"];

type ComDatas = Pick<TransacaoVista, "status" | "data" | "vencimento">;

/** O dia que vale para períodos: o do pagamento, ou o do vencimento enquanto está em aberto. null = sem data. */
export function dataReferencia(t: ComDatas): string | null {
  return t.status === "pago" ? t.data : (t.vencimento ?? t.data);
}

export function situacaoDe(t: ComDatas, hoje: string): Situacao {
  if (t.status === "cancelado") return "cancelada";
  if (t.status === "pago") return "paga";
  const ref = dataReferencia(t);
  return ref && ref < hoje ? "vencida" : "aberta";
}

export const rotuloSituacao = (s: Situacao, tipo: TransacaoVista["tipo"]) =>
  ({ aberta: "Aberta", vencida: "Vencida", paga: tipo === "entrada" ? "Recebida" : "Paga", cancelada: "Cancelada" })[s];

/** Conta a pagar ou a receber: tem vencimento ou ainda está em aberto. Um gasto comum já pago é só um lançamento. */
export const ehContaAPagarOuReceber = (t: TransacaoVista) =>
  (t.tipo === "saida" || t.tipo === "entrada") && (!!t.vencimento || STATUS_ABERTOS.includes(t.status));

// ---------------------------------------------------------------- filtros
export interface FiltroGerencial extends Recorte {
  inicio: string;
  fim: string;
}

type ContaFiltro = Pick<ContaComSaldo, "id" | "tipo" | "titularId">;

/** Contas que entram no filtro de conta e titular; null quando nenhum dos dois foi escolhido. */
export function contasDoFiltro(contas: ContaFiltro[], r: Recorte): Set<string> | null {
  if (!r.conta && !r.titular) return null;
  return new Set(
    contas
      .filter((c) => !r.conta || c.id === r.conta)
      .filter((c) => !r.titular || (r.titular === NENHUM ? !c.titularId : c.titularId === r.titular))
      .map((c) => c.id),
  );
}

const bate = (filtro: string | null, id: string | null | undefined) => !filtro || (filtro === NENHUM ? !id : id === filtro);

export function passaNoFiltro(t: TransacaoVista, r: Recorte, daConta: Set<string> | null): boolean {
  return (
    bate(r.empreendimento, t.empreendimentoId) &&
    bate(r.centro, t.centroCustoId) &&
    bate(r.categoria, t.categoriaId) &&
    (!daConta || (!!t.contaId && daConta.has(t.contaId)) || (t.tipo === "transferencia" && !!t.contaDestinoId && daConta.has(t.contaDestinoId)))
  );
}

// ---------------------------------------------------------------- linhas classificadas
export interface LinhaGerencial {
  t: TransacaoVista;
  /** Dia que vale para o período */
  ref: string;
  /** Pago até hoje. Pago com data futura (parcela) ainda é previsão. */
  realizado: boolean;
  natureza: "receita" | "despesa" | "investimento" | "transferencia" | "fatura";
  /** Centavos na natureza: reembolso é despesa negativa. */
  valor: number;
}

export function classificar(t: TransacaoVista, modo: ModoCartao, hoje: string): LinhaGerencial | null {
  const ref = dataReferencia(t);
  if (t.status === "cancelado" || !ref) return null;
  const base = { t, ref, realizado: t.status === "pago" && ref <= hoje };
  if (t.tipo === "entrada")
    return t.reembolsoDeId ? { ...base, natureza: "despesa", valor: -t.valorCentavos } : { ...base, natureza: "receita", valor: t.valorCentavos };
  if (t.tipo === "saida") return { ...base, natureza: contaComoSaida(t, modo) ? "despesa" : "fatura", valor: t.valorCentavos };
  return { ...base, natureza: t.tipo, valor: t.valorCentavos };
}

export const noPeriodo = (l: LinhaGerencial, f: { inicio: string; fim: string }) => l.ref >= f.inicio && l.ref <= f.fim;

// ---------------------------------------------------------------- resumo
export interface Par {
  realizado: number;
  previsto: number;
}
const par = (): Par => ({ realizado: 0, previsto: 0 });
const somar = (p: Par, l: LinhaGerencial) => {
  p[l.realizado ? "realizado" : "previsto"] += l.valor;
};

export interface Contas {
  quantidade: number;
  total: number;
}
export interface ResumoGerencial {
  receitas: Par;
  despesas: Par;
  resultado: Par;
  investimentos: Par;
  /** Contas em aberto com vencimento dentro do período */
  pagarVencidas: Contas;
  pagarAVencer: Contas;
  receberVencidas: Contas;
  receberAVencer: Contas;
}

export function resumoGerencial(linhas: LinhaGerencial[], hoje: string): ResumoGerencial {
  const contas = (): Contas => ({ quantidade: 0, total: 0 });
  const r: ResumoGerencial = {
    receitas: par(),
    despesas: par(),
    resultado: par(),
    investimentos: par(),
    pagarVencidas: contas(),
    pagarAVencer: contas(),
    receberVencidas: contas(),
    receberAVencer: contas(),
  };
  for (const l of linhas) {
    if (l.natureza === "receita") somar(r.receitas, l);
    else if (l.natureza === "despesa") somar(r.despesas, l);
    else if (l.natureza === "investimento") somar(r.investimentos, l);
    if ((l.t.tipo === "saida" || l.t.tipo === "entrada") && STATUS_ABERTOS.includes(l.t.status)) {
      const vencida = l.ref < hoje;
      const c = l.t.tipo === "saida" ? (vencida ? r.pagarVencidas : r.pagarAVencer) : vencida ? r.receberVencidas : r.receberAVencer;
      c.quantidade += 1;
      c.total += l.t.valorCentavos;
    }
  }
  r.resultado = { realizado: r.receitas.realizado - r.despesas.realizado, previsto: r.receitas.previsto - r.despesas.previsto };
  return r;
}

// ---------------------------------------------------------------- por categoria, centro de custo...
export interface LinhaGrupo {
  id: string | null;
  nome: string;
  receitas: Par;
  despesas: Par;
}

/** Receitas e despesas por grupo. A soma das linhas é igual ao resumo do mesmo filtro. */
export function agrupar(linhas: LinhaGerencial[], por: "categoria" | "centro" | "empreendimento"): LinhaGrupo[] {
  const chave = {
    categoria: (t: TransacaoVista) => [t.categoriaId, t.categoria, "Sem categoria"] as const,
    centro: (t: TransacaoVista) => [t.centroCustoId, t.centroCusto, "Sem centro de custo"] as const,
    empreendimento: (t: TransacaoVista) => [t.empreendimentoId, t.empreendimento, "Sem empreendimento"] as const,
  }[por];
  const grupos = new Map<string | null, LinhaGrupo>();
  for (const l of linhas) {
    if (l.natureza !== "receita" && l.natureza !== "despesa") continue;
    const [id, nome, sem] = chave(l.t);
    const g = grupos.get(id ?? null) ?? { id: id ?? null, nome: nome ?? sem, receitas: par(), despesas: par() };
    somar(l.natureza === "receita" ? g.receitas : g.despesas, l);
    grupos.set(id ?? null, g);
  }
  const tamanho = (g: LinhaGrupo) => Math.abs(g.despesas.realizado + g.despesas.previsto) + Math.abs(g.receitas.realizado + g.receitas.previsto);
  return [...grupos.values()].sort((a, b) => Number(a.id === null) - Number(b.id === null) || tamanho(b) - tamanho(a) || a.nome.localeCompare(b.nome, "pt-BR"));
}

// ---------------------------------------------------------------- fluxo de caixa
/** Dinheiro em caixa: conta corrente e carteira. Com uma conta escolhida no filtro, é ela, qualquer que seja o tipo. */
export function contasDeCaixa(contas: ContaFiltro[], r: Recorte): Set<string> {
  const doFiltro = contasDoFiltro(contas, r);
  return new Set(
    contas.filter((c) => (r.conta ? c.id === r.conta : (c.tipo === "corrente" || c.tipo === "carteira") && (!doFiltro || doFiltro.has(c.id)))).map((c) => c.id),
  );
}

/** Quanto o lançamento muda o caixa. Transferência entre duas contas do caixa dá zero. */
export function efeitoNoCaixa(t: TransacaoVista, caixa: ReadonlySet<string>): number {
  const contas = new Set([t.contaId, t.contaDestinoId].filter((c): c is string => !!c && caixa.has(c)));
  return [...contas].reduce((s, c) => s + efeitoNaConta(t, c), 0);
}

export interface FaixaFluxo {
  inicio: string;
  fim: string;
  rotulo: string;
  entradas: Par;
  saidas: Par;
  /** Saldo no fim da faixa, com o previsto. null quando há filtro que não combina com saldo. */
  saldo: number | null;
}

export interface Fluxo {
  faixas: FaixaFluxo[];
  entradas: Par;
  saidas: Par;
  saldoInicial: number | null;
  saldoFinal: number | null;
}

const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

/** Divide o período em dias (até 31), semanas (até 92 dias) ou meses. */
export function faixasDoPeriodo(inicio: string, fim: string): { inicio: string; fim: string; rotulo: string }[] {
  const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / 864e5) + 1;
  const faixas: { inicio: string; fim: string; rotulo: string }[] = [];
  for (let de = inicio; de <= fim;) {
    const natural = dias <= 31 ? de : dias <= 92 ? somarDias(de, 6 - diaDaSemana(de)) : fimDoMes(de);
    const ate = natural < fim ? natural : fim;
    faixas.push({
      inicio: de,
      fim: ate,
      rotulo: dias <= 31 ? dm(de) : dias <= 92 ? `${dm(de)} a ${dm(ate)}` : `${mesCurto(de.slice(0, 7))} ${de.slice(2, 4)}`,
    });
    de = somarDias(ate, 1);
  }
  return faixas;
}

/**
 * Fluxo de caixa do período. Conta vencida e não paga entra no dia de hoje: o dinheiro ainda não andou.
 * `linhas` são as do filtro (pode trazer dias fora do período).
 * saldoReferencia: saldo real das contas de caixa em min(fim do período, hoje); null esconde os saldos.
 */
export function fluxoDeCaixa(
  linhas: LinhaGerencial[],
  caixa: ReadonlySet<string>,
  periodo: { inicio: string; fim: string },
  saldoReferencia: number | null,
  hoje: string,
): Fluxo {
  const faixas: FaixaFluxo[] = faixasDoPeriodo(periodo.inicio, periodo.fim).map((f) => ({ ...f, entradas: par(), saidas: par(), saldo: null }));
  const entradas = par();
  const saidas = par();
  let realizadoNoPeriodo = 0;
  let previstoAntes = 0; // período que só começa no futuro: o que está previsto até lá também entra no saldo inicial
  for (const l of linhas) {
    const efeito = efeitoNoCaixa(l.t, caixa);
    if (!efeito) continue;
    const dia = l.realizado || l.ref > hoje ? l.ref : hoje;
    if (dia < periodo.inicio || dia > periodo.fim) {
      if (!l.realizado && dia < periodo.inicio) previstoAntes += efeito;
      continue;
    }
    const f = faixas.find((x) => dia <= x.fim)!;
    const k = l.realizado ? "realizado" : "previsto";
    if (efeito > 0) {
      f.entradas[k] += efeito;
      entradas[k] += efeito;
    } else {
      f.saidas[k] -= efeito;
      saidas[k] -= efeito;
    }
    if (l.realizado) realizadoNoPeriodo += efeito;
  }
  if (saldoReferencia === null) return { faixas, entradas, saidas, saldoInicial: null, saldoFinal: null };
  const saldoInicial = saldoReferencia - realizadoNoPeriodo + previstoAntes;
  let saldo = saldoInicial;
  for (const f of faixas) {
    saldo += f.entradas.realizado + f.entradas.previsto - f.saidas.realizado - f.saidas.previsto;
    f.saldo = saldo;
  }
  return { faixas, entradas, saidas, saldoInicial, saldoFinal: saldo };
}

// ---------------------------------------------------------------- fôlego do caixa
export interface Folego {
  atraso: number;
  menor: number;
  menorEm: string;
  /** Primeiro dia em que o caixa fica abaixo de zero */
  negativoEm: string | null;
  final: number;
}

/** Simula o caixa dos próximos dias com o que está previsto. atraso: e se os clientes pagarem N dias depois? */
export function folegoDoCaixa(linhas: LinhaGerencial[], caixa: ReadonlySet<string>, saldoHoje: number, hoje: string, dias: number, atraso = 0): Folego {
  const fim = somarDias(hoje, dias);
  const porDia = new Map<string, number>();
  for (const l of linhas) {
    if (l.realizado) continue;
    const previsto = l.ref > hoje ? l.ref : hoje;
    const dia = l.t.tipo === "entrada" && atraso ? somarDias(previsto, atraso) : previsto;
    if (dia <= fim) porDia.set(dia, (porDia.get(dia) ?? 0) + efeitoNoCaixa(l.t, caixa));
  }
  const r: Folego = { atraso, menor: saldoHoje, menorEm: hoje, negativoEm: saldoHoje < 0 ? hoje : null, final: saldoHoje };
  for (const dia of [...porDia.keys()].sort()) {
    r.final += porDia.get(dia)!;
    if (r.final < r.menor) [r.menor, r.menorEm] = [r.final, dia];
    if (r.final < 0 && !r.negativoEm) r.negativoEm = dia;
  }
  return r;
}
