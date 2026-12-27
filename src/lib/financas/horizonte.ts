// Os próximos dias do dinheiro: contas em aberto, contas fixas e o gasto do dia a dia, a partir do saldo de hoje.
import { somarDias } from "./datas";
import { parcelar } from "./parcelas";
import { compromissos, ocorrenciasNoPeriodo, type ContaEmAberto, type EventoFixo, type RecorrenciaBase } from "./projecao";

export interface DiaHorizonte {
  data: string;
  saldo: number;
  eventos: EventoFixo[];
}

const sinal = (e: EventoFixo) => (e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos);

/** O primeiro dia é hoje. */
export function montarHorizonte(p: {
  hoje: string;
  dias: number;
  saldo: number;
  emAberto: ContaEmAberto[];
  recorrencias: RecorrenciaBase[];
  gastoPorDia: number;
}): DiaHorizonte[] {
  const fim = somarDias(p.hoje, p.dias);
  const eventos = [...ocorrenciasNoPeriodo(p.recorrencias, p.hoje, fim), ...compromissos(p.emAberto, p.hoje, fim)];
  const out: DiaHorizonte[] = [];
  let saldo = p.saldo;
  for (let i = 0; i <= p.dias; i++) {
    const data = somarDias(p.hoje, i);
    const doDia = eventos.filter((e) => e.data === data);
    // O gasto de hoje já está (ou será) lançado: a média começa amanhã.
    saldo += doDia.reduce((s, e) => s + sinal(e), 0) - (i > 0 ? p.gastoPorDia : 0);
    out.push({ data, saldo, eventos: doDia });
  }
  return out;
}

/** O dia mais apertado e o primeiro dia abaixo de zero. */
export function pontoMaisBaixo(dias: DiaHorizonte[]) {
  const menor = dias.reduce((a, d) => (d.saldo < a.saldo ? d : a));
  return { menor, negativo: dias.find((d) => d.saldo < 0) ?? null };
}

/** "E se eu comprar isto hoje?": os mesmos dias com a compra (primeira parcela hoje, as outras nos meses seguintes). */
export function comCompra(dias: DiaHorizonte[], totalCentavos: number, parcelas: number): DiaHorizonte[] {
  if (!dias.length || totalCentavos <= 0) return dias;
  const pagas = parcelar(totalCentavos, parcelas, dias[0].data);
  return dias.map((d) => ({ ...d, saldo: d.saldo - pagas.reduce((s, x) => s + (x.data <= d.data ? x.valorCentavos : 0), 0) }));
}
