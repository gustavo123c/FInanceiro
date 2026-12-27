// Quanto dá para gastar por dia e como o saldo do mês deve andar até o último dia.
import { somarDias } from "./datas";
import { deslocarMes, diasNoMes, limitesDoMes } from "./periodo";
import { calcularResumo, filtrarPeriodo } from "./calculos";
import { previsaoDoMes, ritmoDoMes } from "./analise";
import { gastoHabitual } from "./gasto-habitual";
import type { ModoCartao, Movimento } from "./tipos";

export interface RecorrenciaBase {
  descricao: string;
  tipo: string;
  valorCentavos: number;
  frequencia: "semanal" | "mensal" | "anual";
  proximaData: string;
  /** Dia do mês cadastrado; sem ele, vale o da próxima data. */
  dia?: number | null;
  ativa: boolean;
}

export interface EventoFixo {
  data: string;
  descricao: string;
  valorCentavos: number;
  tipo: "entrada" | "saida" | "investimento";
}

function avancar(data: string, f: RecorrenciaBase["frequencia"], diaOriginal: number): string {
  if (f === "semanal") return somarDias(data, 7);
  const [a, m] = data.split("-").map(Number);
  const [na, nm] = f === "anual" ? [a + 1, m] : m === 12 ? [a + 1, 1] : [a, m + 1];
  const mes = `${na}-${String(nm).padStart(2, "0")}`;
  return `${mes}-${String(Math.min(diaOriginal, diasNoMes(mes))).padStart(2, "0")}`;
}

/** Contas fixas que ainda vão acontecer entre `de` e `ate`. Uma atrasada (não lançada) conta em `de`. */
export function ocorrenciasNoPeriodo(recs: RecorrenciaBase[], de: string, ate: string): EventoFixo[] {
  const out: EventoFixo[] = [];
  for (const r of recs) {
    if (!r.ativa || r.tipo === "transferencia" || r.valorCentavos <= 0) continue;
    const diaOriginal = r.dia ?? Number(r.proximaData.slice(8));
    let d = r.proximaData;
    let primeira = true;
    for (let guarda = 0; d <= ate && guarda < 60; guarda++) {
      if (d >= de || primeira) out.push({ data: d < de ? de : d, descricao: r.descricao, valorCentavos: r.valorCentavos, tipo: r.tipo as EventoFixo["tipo"] });
      primeira = false;
      d = avancar(d, r.frequencia, diaOriginal);
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || b.valorCentavos - a.valorCentavos);
}

export interface ContaEmAberto {
  descricao: string;
  valorCentavos: number;
  tipo: string;
  vencimento: string | null;
}

/**
 * Contas em aberto que pesam até `ate`, cada uma no dia dela. A pagar vencida pesa hoje. A receber vencida fica de fora:
 * quem atrasou pode atrasar mais, e não dá para contar com esse dinheiro. Sem vencimento também fica, por não ter dia.
 */
export function compromissos(emAberto: ContaEmAberto[], hoje: string, ate: string): EventoFixo[] {
  return emAberto.flatMap((c) => {
    if (!c.vencimento || c.vencimento > ate || c.tipo === "transferencia") return [];
    const vencida = c.vencimento < hoje;
    if (vencida && c.tipo === "entrada") return [];
    return [{ data: vencida ? hoje : c.vencimento, descricao: c.descricao, valorCentavos: c.valorCentavos, tipo: c.tipo as EventoFixo["tipo"] }];
  });
}

export interface DiaProjetado {
  dia: number;
  saldo: number;
  real: boolean;
  eventos: EventoFixo[];
}

export interface Projecao {
  dias: DiaProjetado[];
  /** O que sobrou no mês até hoje. */
  saldoHoje: number;
  /** Sobra para gastos do dia a dia, já tirando as contas que faltam no mês. */
  livre: number;
  porDia: number;
  diasRestantes: number; // contando hoje
  /** Contas fixas e contas em aberto até o fim do mês. */
  aPagar: number;
  aReceber: number;
  saldoFinal: number;
  primeiroNegativo: { dia: number; causa: EventoFixo | null } | null;
}

/**
 * `saldoAteDia[i]` = saldo do mês acumulado no fim do dia i+1 (real), até hoje.
 * `gastoVariavelPrevisto` = quanto ainda deve sair até o fim do mês no ritmo atual (inclui o que é fixo);
 * a parte que não é conta com dia certo é espalhada igualmente pelos dias que faltam.
 */
export function projetarMes(p: {
  mes: string;
  hoje: string;
  saldoAteDia: number[];
  gastoAindaPrevisto: number;
  /** Média dos últimos meses. Vale na primeira semana, quando um gasto grande ainda engana o ritmo do mês. */
  gastoHabitual?: number;
  recorrencias: RecorrenciaBase[];
  /** Em aberto e ainda fora de `saldoAteDia`. */
  emAberto?: ContaEmAberto[];
}): Projecao | null {
  const n = diasNoMes(p.mes);
  const dia = Number(p.hoje.slice(8));
  if (p.hoje.slice(0, 7) !== p.mes || p.saldoAteDia.length < dia) return null;
  const saldoHoje = p.saldoAteDia[dia - 1];
  const fim = `${p.mes}-${String(n).padStart(2, "0")}`;
  const eventos = [...ocorrenciasNoPeriodo(p.recorrencias, p.hoje, fim), ...compromissos(p.emAberto ?? [], p.hoje, fim)];
  const aPagar = eventos.filter((e) => e.tipo !== "entrada").reduce((s, e) => s + e.valorCentavos, 0);
  const aReceber = eventos.filter((e) => e.tipo === "entrada").reduce((s, e) => s + e.valorCentavos, 0);
  const diasDepois = n - dia;
  const variavel = p.gastoHabitual && dia < 7 ? p.gastoHabitual * diasDepois : Math.max(0, p.gastoAindaPrevisto - aPagar);
  const porDiaVariavel = diasDepois > 0 ? variavel / diasDepois : 0;

  const dias: DiaProjetado[] = [];
  let exato = saldoHoje; // sem arredondar: um centavo por dia vira diferença no fim do mês
  let primeiroNegativo: Projecao["primeiroNegativo"] = null;
  for (let d = 1; d <= n; d++) {
    const data = `${p.mes}-${String(d).padStart(2, "0")}`;
    const doDia = eventos.filter((e) => e.data === data);
    let saldo: number;
    if (d < dia) saldo = p.saldoAteDia[d - 1];
    else {
      const fixo = doDia.reduce((s, e) => s + (e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos), 0);
      exato += fixo - (d > dia ? porDiaVariavel : 0);
      saldo = Math.round(exato);
    }
    dias.push({ dia: d, saldo, real: d <= dia, eventos: doDia });
    if (!primeiroNegativo && d >= dia && saldo < 0) {
      const causa = doDia.filter((e) => e.tipo !== "entrada").sort((a, b) => b.valorCentavos - a.valorCentavos)[0] ?? null;
      primeiroNegativo = { dia: d, causa };
    }
  }
  const livre = saldoHoje + aReceber - aPagar;
  const diasRestantes = n - dia + 1;
  return {
    dias,
    saldoHoje,
    livre,
    porDia: livre > 0 ? Math.floor(livre / diasRestantes) : 0,
    diasRestantes,
    aPagar,
    aReceber,
    saldoFinal: dias[n - 1].saldo,
    primeiroNegativo,
  };
}

/** Tudo junto para o mês corrente: ritmo → previsão → projeção dia a dia (usado na tela inicial e no assistente). */
export function projecaoDoMesAtual(todas: Movimento[], recorrencias: RecorrenciaBase[], hoje: string, modo: ModoCartao, emAberto: ContaEmAberto[] = []) {
  const mes = hoje.slice(0, 7);
  const { inicio, fim } = limitesDoMes(mes);
  const doMes = filtrarPeriodo(todas, inicio, fim);
  const anteriores = [1, 2, 3].map((n) => {
    const m = deslocarMes(mes, -n);
    const l = limitesDoMes(m);
    return { mes: m, movs: filtrarPeriodo(todas, l.inicio, l.fim) };
  });
  const ritmo = ritmoDoMes(doMes, mes, anteriores, hoje, modo);
  const saldo = calcularResumo(doMes, modo).saldo;
  const previsao = previsaoDoMes(ritmo, mes, saldo);
  const dia = Number(hoje.slice(8));
  const saldoAteDia = Array.from(
    { length: dia },
    (_, i) => calcularResumo(filtrarPeriodo(doMes, inicio, `${mes}-${String(i + 1).padStart(2, "0")}`), modo).saldo,
  );
  const projecao = projetarMes({
    mes,
    hoje,
    saldoAteDia,
    gastoAindaPrevisto: previsao ? previsao.gastoPrevisto - previsao.gastoAteHoje : 0,
    gastoHabitual: gastoHabitual(todas, recorrencias, hoje, modo),
    recorrencias,
    emAberto,
  });
  return { ritmo, previsao, projecao };
}
