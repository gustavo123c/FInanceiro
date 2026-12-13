// Retrospectiva do ano ("Seu 2026"): os destaques de janeiro até hoje (ou até dezembro, para anos fechados).
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, maioresGastos, topEstabelecimentos } from "./calculos";
import { gastoPorDia } from "./analise";

export interface MesDoAno {
  mes: string; // aaaa-mm
  gastos: number;
  saldo: number;
  temDados: boolean;
}

export interface RetrospectivaAno {
  ano: number;
  lancamentos: number;
  entradas: number;
  gastos: number;
  investido: number;
  saldo: number;
  taxaEconomia: number | null;
  meses: MesDoAno[];
  mesMaisCaro: MesDoAno | null;
  mesQueMaisSobrou: MesDoAno | null;
  categorias: { nome: string; total: number; fracao: number }[];
  maiorGasto: { descricao: string; valor: number; data: string } | null;
  lugar: { nome: string; vezes: number; total: number } | null;
  diasSemGastar: number;
  diasContados: number;
}

/** `ate`: último mês que entra (aaaa-mm), normalmente o mês atual. */
export function montarRetrospectivaAno(movs: Movimento[], ano: number, ate: string, modo: ModoCartao): RetrospectivaAno | null {
  const doAno = movs.filter((m) => m.data?.startsWith(`${ano}-`) && m.data.slice(0, 7) <= ate);
  if (!doAno.length) return null;
  const r = calcularResumo(doAno, modo);
  const ultimoMes = ate.startsWith(`${ano}-`) ? Number(ate.slice(5, 7)) : 12;
  const meses: MesDoAno[] = Array.from({ length: ultimoMes }, (_, i) => {
    const mes = `${ano}-${String(i + 1).padStart(2, "0")}`;
    const lista = doAno.filter((m) => m.data!.startsWith(mes));
    const rm = calcularResumo(lista, modo);
    return { mes, gastos: rm.saidas, saldo: rm.saldo, temDados: lista.length > 0 };
  });
  const comDados = meses.filter((m) => m.temDados);
  const mesMaisCaro = comDados.reduce<MesDoAno | null>((a, m) => (m.gastos > (a?.gastos ?? 0) ? m : a), null);
  const mesQueMaisSobrou = comDados.reduce<MesDoAno | null>((a, m) => (m.saldo > (a?.saldo ?? 0) ? m : a), null);
  // Dias sem gastar: só nos meses em que você usou o app (meses vazios não contam como "economia").
  let diasSemGastar = 0;
  let diasContados = 0;
  for (const m of comDados) {
    const porDia = gastoPorDia(doAno, m.mes, modo);
    const ultimoDia = Math.max(...doAno.filter((t) => t.data!.startsWith(m.mes)).map((t) => Number(t.data!.slice(8, 10))));
    const dias = m.mes === ate ? porDia.slice(0, ultimoDia) : porDia;
    diasContados += dias.length;
    diasSemGastar += dias.filter((g) => g <= 0).length;
  }
  const maior = maioresGastos(doAno, modo, 1)[0];
  const lugar = topEstabelecimentos(doAno, modo)
    .filter((e) => e.quantidade >= 3)
    .sort((a, b) => b.quantidade - a.quantidade)[0];
  return {
    ano,
    lancamentos: doAno.length,
    entradas: r.entradas,
    gastos: r.saidas,
    investido: r.investido,
    saldo: r.saldo,
    taxaEconomia: r.entradas > 0 ? Math.max(0, r.saldo) / r.entradas : null,
    meses,
    mesMaisCaro,
    mesQueMaisSobrou,
    categorias: r.saidas > 0 ? r.porCategoria.slice(0, 3).map((c) => ({ nome: c.categoria, total: c.total, fracao: c.total / r.saidas })) : [],
    maiorGasto: maior ? { descricao: maior.descricao, valor: maior.valorCentavos, data: maior.data! } : null,
    lugar: lugar ? { nome: lugar.nome, vezes: lugar.quantidade, total: lugar.total } : null,
    diasSemGastar,
    diasContados,
  };
}
