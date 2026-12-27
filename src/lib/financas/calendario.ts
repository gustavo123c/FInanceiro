// O mês em dias: o que entrou e saiu, o que ainda vence e quanto sobra em cada um.
import { calcularResumo, filtrarPeriodo } from "./calculos";
import { diaDaSemana, somarDias } from "./datas";
import { limitesDoMes } from "./periodo";
import { compromissos, ocorrenciasNoPeriodo, type ContaEmAberto, type RecorrenciaBase } from "./projecao";
import type { ModoCartao, Movimento } from "./tipos";

export interface ItemDoDia {
  descricao: string;
  valorCentavos: number;
  tipo: string;
  /** Já aconteceu; senão, é previsto. */
  feito: boolean;
}

export interface DiaDoCalendario {
  data: string;
  entra: number;
  /** Gastos e o que foi guardado. */
  sai: number;
  /** O que sobra do mês no fim deste dia. */
  sobra: number;
  previsto: boolean;
  itens: ItemDoDia[];
}

export interface CalendarioDoMes {
  /** Quadradinhos vazios antes do dia 1º (a semana começa no domingo). */
  vazios: number;
  dias: DiaDoCalendario[];
  pior: DiaDoCalendario | null;
}

/** `movs` são os pagos do mês; `emAberto`, tudo o que falta pagar ou receber, de qualquer data. */
export function calendarioDoMes(p: {
  mes: string;
  hoje: string;
  movs: Movimento[];
  emAberto: ContaEmAberto[];
  recorrencias: RecorrenciaBase[];
  modo: ModoCartao;
}): CalendarioDoMes {
  const { inicio, fim } = limitesDoMes(p.mes);
  // Sempre a partir de hoje, e só depois o recorte: assim o que está atrasado não reaparece no dia 1º de cada mês que vem.
  const eventos =
    fim < p.hoje ? [] : [...ocorrenciasNoPeriodo(p.recorrencias, p.hoje, fim), ...compromissos(p.emAberto, p.hoje, fim)].filter((e) => e.data >= inicio);
  const dias: DiaDoCalendario[] = [];
  let sobra = 0;
  for (let data = inicio; data <= fim; data = somarDias(data, 1)) {
    const doDia = filtrarPeriodo(p.movs, data, data);
    const r = calcularResumo(doDia, p.modo);
    const previstos = eventos.filter((e) => e.data === data);
    const soma = (entrada: boolean) => previstos.reduce((s, e) => s + ((e.tipo === "entrada") === entrada ? e.valorCentavos : 0), 0);
    const entra = r.entradas + soma(true);
    const sai = r.saidas + r.investido + soma(false);
    sobra += entra - sai;
    dias.push({
      data,
      entra,
      sai,
      sobra,
      previsto: data > p.hoje,
      itens: [
        ...doDia
          .filter((m) => m.tipo !== "transferencia" && !(m.ehPagamentoFatura && p.modo === "por_compra"))
          .map((m) => ({ descricao: m.descricao, valorCentavos: m.valorCentavos, tipo: m.tipo as string, feito: true })),
        ...previstos.map((e) => ({ descricao: e.descricao, valorCentavos: e.valorCentavos, tipo: e.tipo as string, feito: false })),
      ],
    });
  }
  const daqui = dias.filter((d) => d.data >= p.hoje);
  return { vazios: diaDaSemana(inicio), dias, pior: daqui.length ? daqui.reduce((a, d) => (d.sobra < a.sobra ? d : a)) : null };
}
