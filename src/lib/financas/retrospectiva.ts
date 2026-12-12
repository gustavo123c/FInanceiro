// Retrospectiva do mês: os destaques que viram as telas animadas ("stories").
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, maioresGastos, topEstabelecimentos } from "./calculos";
import { gastoPorDia } from "./analise";
import { diaDaSemana } from "./datas";
import { diasNoMes } from "./periodo";

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export interface Retrospectiva {
  mes: string;
  lancamentos: number;
  entradas: number;
  gastos: number;
  investido: number;
  saldo: number;
  taxaEconomia: number | null; // 0..1
  categoria: { nome: string; total: number; fracao: number } | null;
  maiorGasto: { descricao: string; valor: number; data: string } | null;
  lugar: { nome: string; vezes: number; total: number } | null;
  diaDaSemana: { nome: string; total: number } | null;
  diasSemGastar: number;
  dias: number;
  comparacao: { gastosAntes: number; variacao: number } | null; // fração: 0.12 = 12% a mais
}

export function montarRetrospectiva(movs: Movimento[], anteriores: Movimento[], mes: string, modo: ModoCartao): Retrospectiva | null {
  const doMes = movs.filter((m) => m.data?.startsWith(mes));
  if (!doMes.length) return null;
  const r = calcularResumo(doMes, modo);
  const cat = r.porCategoria[0];
  const maior = maioresGastos(doMes, modo, 1)[0];
  const lugar = topEstabelecimentos(doMes, modo).find((e) => e.quantidade >= 2);
  const porDia = gastoPorDia(doMes, mes, modo);
  const n = diasNoMes(mes);
  const semana = Array(7).fill(0) as number[];
  porDia.forEach((g, i) => (semana[diaDaSemana(`${mes}-${String(i + 1).padStart(2, "0")}`)] += g));
  const iSemana = semana.indexOf(Math.max(...semana));
  const ant = anteriores.length ? calcularResumo(anteriores, modo) : null;
  return {
    mes,
    lancamentos: doMes.length,
    entradas: r.entradas,
    gastos: r.saidas,
    investido: r.investido,
    saldo: r.saldo,
    taxaEconomia: r.entradas > 0 ? Math.max(0, r.saldo) / r.entradas : null,
    categoria: cat && r.saidas > 0 ? { nome: cat.categoria, total: cat.total, fracao: cat.total / r.saidas } : null,
    maiorGasto: maior ? { descricao: maior.descricao, valor: maior.valorCentavos, data: maior.data! } : null,
    lugar: lugar ? { nome: lugar.nome, vezes: lugar.quantidade, total: lugar.total } : null,
    diaDaSemana: semana[iSemana] > 0 ? { nome: SEMANA[iSemana], total: semana[iSemana] } : null,
    diasSemGastar: porDia.filter((g) => g <= 0).length,
    dias: n,
    comparacao: ant && ant.saidas > 0 ? { gastosAntes: ant.saidas, variacao: (r.saidas - ant.saidas) / ant.saidas } : null,
  };
}
