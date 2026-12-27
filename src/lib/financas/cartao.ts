// A fatura do cartão a partir dos lançamentos: em qual fatura cada compra cai, quando fecha e o que já está comprometido.
import { deslocarMes, diasNoMes } from "./periodo";
import { somarDias } from "./datas";
import type { Movimento } from "./tipos";

export interface CompraNoCartao {
  id: string;
  descricao: string;
  data: string;
  /** Negativo: estorno, que abate a fatura. */
  valorCentavos: number;
  parcela: { numero: number; de: number } | null;
}

export interface Fatura {
  /** Dia em que fecha: a compra feita nele já cai na seguinte. */
  fecha: string;
  vence: string | null;
  total: number;
  /** Quanto do total são parcelas. */
  parcelado: number;
  compras: CompraNoCartao[];
}

export interface Cartao {
  /** Sem o dia de fechamento, cada "fatura" é o mês do calendário. */
  porMes: boolean;
  aberta: Fatura;
  /** A última que fechou e ainda não venceu. */
  fechada: Fatura | null;
  /** As seguintes que já têm alguma parcela. */
  proximas: Fatura[];
  comprometido: number;
  /** A partir deste dia a compra só cai na fatura seguinte. */
  melhorDia: string | null;
}

const noMes = (mes: string, dia: number) => `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, "0")}`;

/** Fechamento da fatura em que cai uma compra feita em `data`. */
export function fechamentoDe(data: string, dia: number): string {
  const mes = data.slice(0, 7);
  const deste = noMes(mes, dia);
  return data < deste ? deste : noMes(deslocarMes(mes, 1), dia);
}

/** O primeiro dia de vencimento depois do fechamento. */
export function vencimentoDe(fecha: string, dia: number): string {
  const mes = fecha.slice(0, 7);
  const deste = noMes(mes, dia);
  return deste > fecha ? deste : noMes(deslocarMes(mes, 1), dia);
}

const anterior = (fecha: string, dia: number) => noMes(deslocarMes(fecha.slice(0, 7), -1), dia);

export function parcelaDe(descricao: string): CompraNoCartao["parcela"] {
  const m = descricao.match(/\((\d{1,2})\/(\d{1,2})\)\s*$/);
  return m && Number(m[2]) > 1 && Number(m[1]) <= Number(m[2]) ? { numero: Number(m[1]), de: Number(m[2]) } : null;
}

/** Compra no crédito ou qualquer gasto numa conta de cartão. Pagar a fatura não é compra. Dinheiro que volta para o cartão abate. */
export function comprasDoCartao(movs: Movimento[], contasDeCartao: ReadonlySet<string>): CompraNoCartao[] {
  return movs.flatMap((m) => {
    if (!m.data || m.ehPagamentoFatura) return [];
    const daConta = !!m.contaId && contasDeCartao.has(m.contaId);
    const compra = m.tipo === "saida" && (m.formaPagamento === "credito" || daConta);
    if (!compra && !(m.tipo === "entrada" && daConta)) return [];
    return [{ id: m.id, descricao: m.descricao, data: m.data, valorCentavos: compra ? m.valorCentavos : -m.valorCentavos, parcela: parcelaDe(m.descricao) }];
  });
}

export function montarCartao(p: { compras: CompraNoCartao[]; fechamento: number | null; vencimento: number | null; hoje: string }): Cartao {
  const dia = p.fechamento ?? 1;
  const porFatura = new Map<string, CompraNoCartao[]>();
  for (const c of p.compras) {
    const f = fechamentoDe(c.data, dia);
    porFatura.set(f, [...(porFatura.get(f) ?? []), c]);
  }
  const fatura = (fecha: string): Fatura => {
    const compras = (porFatura.get(fecha) ?? []).sort((a, b) => b.data.localeCompare(a.data) || b.valorCentavos - a.valorCentavos);
    const soma = (l: CompraNoCartao[]) => l.reduce((s, c) => s + c.valorCentavos, 0);
    return {
      fecha,
      vence: p.fechamento && p.vencimento ? vencimentoDe(fecha, p.vencimento) : null,
      total: soma(compras),
      parcelado: soma(compras.filter((c) => c.parcela)),
      compras,
    };
  };
  const fechaAberta = fechamentoDe(p.hoje, dia);
  const passada = fatura(anterior(fechaAberta, dia));
  const proximas = [...porFatura.keys()]
    .filter((f) => f > fechaAberta)
    .sort()
    .map(fatura);
  return {
    porMes: !p.fechamento,
    aberta: fatura(fechaAberta),
    fechada: passada.vence && passada.vence >= p.hoje && passada.total > 0 ? passada : null,
    proximas,
    comprometido: proximas.reduce((s, f) => s + f.total, 0),
    melhorDia: p.fechamento ? fechaAberta : null,
  };
}

/** Quantos dias até pagar uma compra feita em `data`. */
export function prazoParaPagar(data: string, fechamento: number, vencimento: number): number {
  const vence = vencimentoDe(fechamentoDe(data, fechamento), vencimento);
  let n = 0;
  for (let d = data; d < vence; d = somarDias(d, 1)) n++;
  return n;
}
