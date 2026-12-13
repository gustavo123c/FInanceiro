// Análises derivadas (Início e Resumo). Tudo parte de calcularResumo/contaComoSaida,
// então os números dos gráficos sempre batem com a lista e com os cards.
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, contaComoSaida, ehReembolso, filtrarPeriodo, topEstabelecimentos, totaisPorPessoa, type Resumo } from "./calculos";
import { diasNoMes, limitesDoMes, nomeMes } from "./periodo";
import { formatarBRL } from "./dinheiro";
import { normalizar } from "./texto";

/** Valor líquido de uma saída depois dos reembolsos ligados a ela. */
function gastoLiquidoPorId(movs: Movimento[], modo: ModoCartao): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of movs) if (contaComoSaida(t, modo)) m.set(t.id, t.valorCentavos);
  for (const t of movs) {
    if (ehReembolso(t) && m.has(t.reembolsoDeId!)) m.set(t.reembolsoDeId!, m.get(t.reembolsoDeId!)! - t.valorCentavos);
  }
  return m;
}

// ---------------------------------------------------------------- composição
export interface Composicao {
  gasto: number; // fração do recebido (0..1)
  investido: number;
  sobra: number;
  excedente: number; // quanto o gasto+investido passou do recebido (centavos)
}

export function composicao(r: Resumo): Composicao {
  if (r.entradas <= 0) return { gasto: 0, investido: 0, sobra: 0, excedente: Math.max(0, r.saidas + r.investido) };
  const total = Math.max(r.entradas, r.saidas + r.investido);
  return {
    gasto: r.saidas / total,
    investido: r.investido / total,
    sobra: Math.max(0, r.entradas - r.saidas - r.investido) / total,
    excedente: Math.max(0, r.saidas + r.investido - r.entradas),
  };
}

// ---------------------------------------------------------------- gasto por dia
/** Gasto (líquido) por dia do mês: índice 0 = dia 1. */
export function gastoPorDia(movs: Movimento[], mes: string, modo: ModoCartao): number[] {
  const dias = new Array(diasNoMes(mes)).fill(0);
  const liquido = gastoLiquidoPorId(movs, modo);
  for (const t of movs) {
    if (!t.data || t.data.slice(0, 7) !== mes || !liquido.has(t.id)) continue;
    dias[Number(t.data.slice(8)) - 1] += liquido.get(t.id)!;
  }
  return dias;
}

function acumular(v: number[]): number[] {
  let s = 0;
  return v.map((x) => (s += x));
}

// ---------------------------------------------------------------- ritmo do mês
export interface Ritmo {
  atual: number[]; // acumulado até o dia de referência
  media: number[] | null; // acumulado médio dos meses anteriores (mês inteiro)
  diaReferencia: number; // 1..31
  mesesComparados: number;
  variacao: number | null; // fração: -0.08 = 8% abaixo do ritmo normal
}

/**
 * Gasto acumulado dia a dia no mês vs. a média dos meses anteriores (só os que têm gasto).
 * `anteriores` = movimentos dos meses anteriores, um array por mês.
 */
export function ritmoDoMes(movsMes: Movimento[], mes: string, anteriores: { mes: string; movs: Movimento[] }[], hoje: string, modo: ModoCartao): Ritmo {
  const n = diasNoMes(mes);
  const diaReferencia = hoje.slice(0, 7) === mes ? Number(hoje.slice(8)) : hoje.slice(0, 7) > mes ? n : 0;
  const atual = acumular(gastoPorDia(movsMes, mes, modo)).slice(0, diaReferencia);

  const series = anteriores
    .map((a) => {
      const dias = gastoPorDia(a.movs, a.mes, modo);
      if (!dias.some((d) => d > 0)) return null;
      // Normaliza para o tamanho do mês atual (fevereiro x dezembro)
      const ac = acumular(dias);
      return Array.from({ length: n }, (_, i) => ac[Math.min(i, ac.length - 1)]);
    })
    .filter((s): s is number[] => s !== null);

  if (!series.length) return { atual, media: null, diaReferencia, mesesComparados: 0, variacao: null };
  const media = Array.from({ length: n }, (_, i) => Math.round(series.reduce((s, x) => s + x[i], 0) / series.length));
  const ref = diaReferencia - 1;
  const variacao = ref >= 0 && media[ref] > 0 ? (atual[ref] - media[ref]) / media[ref] : null;
  return { atual, media, diaReferencia, mesesComparados: series.length, variacao };
}

export function fraseRitmo(r: Ritmo): string {
  if (r.media === null) return "Ainda não há meses anteriores para comparar o ritmo.";
  if (r.variacao === null) return "Sem gastos no período de comparação.";
  const pct = Math.round(Math.abs(r.variacao) * 100);
  if (pct < 3) return "Você está no seu ritmo normal de gastos.";
  // O dobro ou mais: "3× o seu ritmo normal" lê melhor que "200% acima".
  if (r.variacao >= 1) {
    const vezes = r.variacao + 1;
    return `Você está gastando ${vezes >= 10 ? Math.round(vezes) : vezes.toFixed(1).replace(".", ",").replace(/,0$/, "")}× o seu ritmo normal.`;
  }
  return r.variacao < 0 ? `Você está ${pct}% abaixo do seu ritmo normal.` : `Você está ${pct}% acima do seu ritmo normal.`;
}

export interface Previsao {
  gastoAteHoje: number;
  gastoPrevisto: number; // gasto total esperado no fim do mês
  saldoPrevisto: number;
  baseadaEm: "historico" | "media-diaria";
}

/**
 * Previsão de fim de mês: quanto ainda deve ser gasto no ritmo atual. Usa o formato dos meses
 * anteriores (quem gasta muito no começo do mês não é projetado em linha reta) e, sem histórico,
 * a média por dia. Só faz sentido no mês corrente, a partir do 3º dia e antes do último.
 */
export function previsaoDoMes(r: Ritmo, mes: string, saldoAtual: number): Previsao | null {
  const n = diasNoMes(mes);
  const dia = r.diaReferencia;
  if (dia < 3 || dia >= n || !r.atual.length) return null;
  const gastoAteHoje = r.atual[dia - 1];
  let gastoPrevisto: number;
  let baseadaEm: Previsao["baseadaEm"];
  if (r.media && r.media[dia - 1] > 0) {
    gastoPrevisto = Math.round(gastoAteHoje * (r.media[n - 1] / r.media[dia - 1]));
    baseadaEm = "historico";
  } else {
    gastoPrevisto = Math.round((gastoAteHoje / dia) * n);
    baseadaEm = "media-diaria";
  }
  gastoPrevisto = Math.max(gastoPrevisto, gastoAteHoje);
  return { gastoAteHoje, gastoPrevisto, saldoPrevisto: saldoAtual - (gastoPrevisto - gastoAteHoje), baseadaEm };
}

// ---------------------------------------------------------------- por mês
export interface Mensal {
  mes: string;
  entradas: number;
  saidas: number;
  investido: number;
  saldo: number;
}

export function resumoPorMes(movs: Movimento[], meses: string[], modo: ModoCartao): Mensal[] {
  return meses.map((mes) => {
    const { inicio, fim } = limitesDoMes(mes);
    const r = calcularResumo(filtrarPeriodo(movs, inicio, fim), modo);
    return { mes, entradas: r.entradas, saidas: r.saidas, investido: r.investido, saldo: r.saldo };
  });
}

// ---------------------------------------------------------------- categorias
export interface CategoriaComparada {
  categoria: string;
  total: number;
  anterior: number;
  variacao: number | null; // fração
  participacao: number; // fração do gasto total
}

export function compararCategorias(atual: Resumo, anterior: Resumo): CategoriaComparada[] {
  const ant = new Map(anterior.porCategoria.map((c) => [c.categoria, c.total]));
  return atual.porCategoria.map((c) => {
    const a = ant.get(c.categoria) ?? 0;
    return {
      categoria: c.categoria,
      total: c.total,
      anterior: a,
      variacao: a > 0 ? (c.total - a) / a : null,
      participacao: atual.saidas > 0 ? c.total / atual.saidas : 0,
    };
  });
}

/** Taxa de economia: quanto do recebido não virou gasto. null se nada foi recebido. */
export function taxaDeEconomia(r: Resumo): number | null {
  return r.entradas > 0 ? (r.entradas - r.saidas) / r.entradas : null;
}

// ---------------------------------------------------------------- insights
const pct = (f: number) => `${Math.round(Math.abs(f) * 100)}%`;

/** Até 3 frases curtas, sempre com número, só a partir de dados reais. */
export function gerarInsights(movs: Movimento[], anteriores: Movimento[], modo: ModoCartao, rotuloAnterior: string): string[] {
  const r = calcularResumo(movs, modo);
  if (r.saidas <= 0 && r.entradas <= 0) return [];
  const ra = calcularResumo(anteriores, modo);
  const out: string[] = [];

  // 1) Maior variação de categoria relevante (≥ R$ 10 de diferença)
  const comp = compararCategorias(r, ra)
    .filter((c) => c.variacao !== null && Math.abs(c.total - c.anterior) >= 1000)
    .sort((a, b) => Math.abs(b.total - b.anterior) - Math.abs(a.total - a.anterior))[0];
  if (comp) {
    out.push(
      `${comp.categoria} ${comp.variacao! > 0 ? "subiu" : "caiu"} ${pct(comp.variacao!)} vs. ${rotuloAnterior} (${formatarBRL(comp.anterior)} → ${formatarBRL(comp.total)}).`,
    );
  }

  // 2) Estabelecimento recorrente (≥ 3 vezes)
  const est = topEstabelecimentos(movs, modo).find((e) => e.quantidade >= 3);
  if (est) {
    out.push(`${est.nome}: ${est.quantidade} vezes, ${formatarBRL(est.total)} no total, média de ${formatarBRL(est.media)}.`);
  }

  // 3) Maior gasto único
  const maior = movs.filter((m) => contaComoSaida(m, modo)).sort((a, b) => b.valorCentavos - a.valorCentavos)[0];
  if (maior && out.length < 3) out.push(`Seu maior gasto foi ${maior.descricao}, ${formatarBRL(maior.valorCentavos)}.`);

  // 4) Quanto do recebido foi gasto
  if (out.length < 3 && r.entradas > 0) out.push(`Você gastou ${pct(r.saidas / r.entradas)} do que recebeu.`);

  // 5) Pessoa com maior envio
  const pessoa = totaisPorPessoa(movs).sort((a, b) => b.enviado - a.enviado)[0];
  if (out.length < 3 && pessoa && pessoa.enviado > 0) out.push(`${pessoa.pessoa} recebeu ${formatarBRL(pessoa.enviado)} seu.`);

  return out.slice(0, 3);
}

/** Variação "↑ R$ 120 a mais que novembro". */
export function fraseComparacaoSaldo(atual: number, anterior: number | null, mesAnterior: string): string | null {
  if (anterior === null) return null;
  const dif = atual - anterior;
  if (dif === 0) return `Igual a ${nomeMes(mesAnterior)}`;
  return `${formatarBRL(Math.abs(dif))} ${dif > 0 ? "a mais" : "a menos"} que ${nomeMes(mesAnterior)}`;
}

// ---------------------------------------------------------------- recorrências detectadas
export interface RecorrenciaDetectada {
  descricao: string;
  valorCentavos: number;
  dia: number;
  meses: number;
  tipo: Movimento["tipo"];
}

/** Mesma descrição e valor, em meses diferentes, em dias parecidos (±3) → provável recorrência. */
export function detectarRecorrencias(movs: Movimento[], jaCadastradas: string[] = []): RecorrenciaDetectada[] {
  const cadastradas = new Set(jaCadastradas.map(normalizar));
  const grupos = new Map<string, Movimento[]>();
  for (const m of movs) {
    if (!m.data || m.tipo === "transferencia" || m.pessoa) continue;
    const k = `${m.tipo}|${normalizar(m.descricao)}|${m.valorCentavos}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  const out: RecorrenciaDetectada[] = [];
  for (const lista of grupos.values()) {
    const porMes = new Map<string, Movimento>();
    for (const m of lista) porMes.set(m.data!.slice(0, 7), m);
    if (porMes.size < 2) continue;
    const dias = [...porMes.values()].map((m) => Number(m.data!.slice(8)));
    if (Math.max(...dias) - Math.min(...dias) > 3) continue;
    const ex = lista[0];
    if (cadastradas.has(normalizar(ex.descricao))) continue;
    out.push({
      descricao: ex.descricao,
      valorCentavos: ex.valorCentavos,
      dia: Math.round(dias.reduce((a, b) => a + b, 0) / dias.length),
      meses: porMes.size,
      tipo: ex.tipo,
    });
  }
  return out.sort((a, b) => b.meses - a.meses || b.valorCentavos - a.valorCentavos);
}

/** Valor curto para eixos: R$ 980, R$ 1,2 mil, R$ 15 mil. */
export function formatarCurto(centavos: number): string {
  const r = Math.abs(centavos) / 100;
  const sinal = centavos < 0 ? "−" : "";
  if (r < 1000) return `${sinal}R$ ${Math.round(r)}`;
  if (r < 1_000_000) {
    const mil = r / 1000;
    return `${sinal}R$ ${mil < 10 ? mil.toFixed(1).replace(".", ",").replace(",0", "") : Math.round(mil)} mil`;
  }
  return `${sinal}R$ ${(r / 1_000_000).toFixed(1).replace(".", ",").replace(",0", "")} mi`;
}
