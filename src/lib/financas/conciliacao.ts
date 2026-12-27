// Conciliação: o que o banco mostra no extrato contra o que foi lançado. Puro: servidor, navegador e testes.
import type { StatusLancamento } from "@/lib/tipos-app";
import { sugerirCategoria } from "./categorias";
import type { TipoMovimento } from "./tipos";
import { normalizar } from "./texto";

/** Quanto o lançamento muda o saldo da conta. Mesma regra da função efeito_na_conta no banco. */
export function efeitoNaConta(
  t: { tipo: TipoMovimento; valorCentavos: number; contaId?: string | null; contaDestinoId?: string | null },
  contaId: string,
): number {
  if (t.tipo === "transferencia") return (t.contaDestinoId === contaId ? t.valorCentavos : 0) - (t.contaId === contaId ? t.valorCentavos : 0);
  if (t.contaId !== contaId) return 0;
  return t.tipo === "entrada" ? t.valorCentavos : -t.valorCentavos;
}

/**
 * O que o lançamento vale como par nesta conta. No cartão, também serve a compra que a pessoa anotou noutra conta:
 * ao confirmar, ela passa para o cartão (função conciliar).
 */
export function efeitoNoPar(t: Parameters<typeof efeitoNaConta>[0] & { anotadaFora?: boolean }, contaId: string): number {
  return t.anotadaFora ? -t.valorCentavos : efeitoNaConta(t, contaId);
}

/** O banco de onde a compra foi anotada também mostra um gasto igual por perto: pode ser dele, e não do cartão. */
export function disputada(
  t: { data: string | null; valorCentavos: number; contaId?: string | null },
  doOutroBanco: { contaId: string; data: string; valorCentavos: number }[],
): boolean {
  return doOutroBanco.some((i) => i.contaId === t.contaId && i.valorCentavos === -t.valorCentavos && !!t.data && distancia(i.data, t.data) <= 3);
}

export interface ItemParaCasar {
  id: string;
  data: string;
  valorCentavos: number;
  descricao: string;
}

export interface Candidato {
  id: string;
  data: string | null;
  vencimento?: string | null;
  status: StatusLancamento;
  descricao: string;
  pessoa?: string | null;
  /** com sinal, já visto do lado desta conta */
  efeito: number;
  /** Pode ser de outra conta: nunca é certo sozinho */
  disputada?: boolean;
}

export interface Par {
  item: string;
  transacao: string;
  /** Dias entre o lançamento e o banco; null se o lançamento não tem data */
  dias: number | null;
  /** false: o valor bate, mas a data está longe ou há mais de um lançamento possível. Vale olhar antes. */
  certeza: boolean;
}

const DIAS_PAGO = 10;
const DIAS_ABERTO = 20;
const distancia = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

// Palavras que aparecem em quase todo extrato e não dizem com quem foi.
const COMUNS = new Set(
  "pix enviado recebido enviada recebida pelo via transf transferencia ted doc compra cartao debito credito pagto pagamento pag boleto conta para com ltda sa me eireli de do da dos das em no na".split(
    " ",
  ),
);
const palavras = (t: string) =>
  new Set(
    normalizar(t)
      .split(" ")
      .filter((p) => p.length > 2 && !COMUNS.has(p) && !/^\d+$/.test(p)),
  );

function parecidas(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) for (const y of b) if (x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)))) return true;
  return false;
}

/**
 * Para cada item do extrato, o lançamento que provavelmente é ele: mesmo valor, mesmo sentido e data próxima.
 * Cada lançamento serve a um item só; primeiro casam os pares mais óbvios.
 * negados: "item|lançamento" que a pessoa já disse que não é.
 */
export function sugerirPares(itens: ItemParaCasar[], candidatos: Candidato[], negados: ReadonlySet<string> = new Set()): Par[] {
  const porValor = new Map<number, (Candidato & { palavras: Set<string>; ramo: string | null })[]>();
  for (const c of candidatos) {
    if (c.status === "cancelado" || c.efeito === 0) continue;
    const l = porValor.get(c.efeito) ?? [];
    l.push({ ...c, palavras: palavras(`${c.descricao} ${c.pessoa ?? ""}`), ramo: sugerirCategoria(c.descricao) });
    porValor.set(c.efeito, l);
  }
  const opcoes = itens.flatMap((i) => {
    const doItem = palavras(i.descricao);
    const ramo = sugerirCategoria(i.descricao);
    return (porValor.get(i.valorCentavos) ?? []).flatMap((c) => {
      if (negados.has(`${i.id}|${c.id}`)) return [];
      const aberto = c.status !== "pago";
      const datas = [c.data, aberto ? c.vencimento : null].filter((d): d is string => !!d);
      const dias = datas.length ? Math.min(...datas.map((d) => distancia(d, i.data))) : null;
      if (dias !== null && dias > (aberto ? DIAS_ABERTO : DIAS_PAGO)) return [];
      const nome = parecidas(doItem, c.palavras);
      // "Posto Shell" no banco e "gasolina" no lançamento: nomes diferentes, mesmo tipo de comércio.
      const mesmoRamo = !nome && ramo !== null && ramo === c.ramo;
      const custo = (dias ?? 6) * 10 + (aberto ? 5 : 0) - (nome ? 25 : mesmoRamo ? 15 : 0);
      const perto = dias !== null && (dias <= 3 || (nome && dias <= (aberto ? 10 : 5)));
      return [{ item: i.id, transacao: c.id, dias, nome, mesmoRamo, perto: perto && !c.disputada, custo, texto: normalizar(c.descricao) }];
    });
  });
  opcoes.sort((a, b) => a.custo - b.custo || a.item.localeCompare(b.item) || a.transacao.localeCompare(b.transacao));

  const usados = new Set<string>();
  const escolhidas: typeof opcoes = [];
  for (const o of opcoes) {
    if (usados.has(o.item) || usados.has(o.transacao)) continue;
    usados.add(o.item);
    usados.add(o.transacao);
    escolhidas.push(o);
  }

  // Só há certeza se nenhuma outra combinação for quase tão provável: ligar este item a um lançamento livre, trocar os
  // pares com outro item, ou um item que ficou sem par servir para o mesmo lançamento.
  const custoDe = new Map(opcoes.map((o) => [`${o.item}|${o.transacao}`, o.custo]));
  const parDe = new Map(escolhidas.map((o) => [o.transacao, o]));
  const textoItem = new Map(itens.map((i) => [i.id, normalizar(i.descricao)]));
  const porItem = new Map<string, typeof opcoes>();
  const porLancamento = new Map<string, typeof opcoes>();
  for (const o of opcoes) {
    porItem.set(o.item, [...(porItem.get(o.item) ?? []), o]);
    porLancamento.set(o.transacao, [...(porLancamento.get(o.transacao) ?? []), o]);
  }
  const emDuvida = (o: (typeof opcoes)[number]) => {
    if (o.nome) return false;
    const outroLancamento = porItem.get(o.item)!.some((r) => {
      if (r.texto === o.texto) return false;
      const dele = parDe.get(r.transacao);
      const troca = dele ? (custoDe.get(`${dele.item}|${o.transacao}`) ?? Infinity) - dele.custo : 0;
      return r.custo - o.custo + troca <= 10;
    });
    const outroItem = () =>
      porLancamento.get(o.transacao)!.some((r) => !usados.has(r.item) && textoItem.get(r.item) !== textoItem.get(o.item) && r.custo - o.custo <= 10);
    return outroLancamento || outroItem();
  };
  return escolhidas.map((o) => ({ item: o.item, transacao: o.transacao, dias: o.dias, certeza: o.perto && !emDuvida(o) }));
}

/** Tipo provável de um item que ainda não foi lançado (a pessoa confere antes de salvar). */
export function tipoProvavel(valorCentavos: number, descricao: string, noCartao = false): TipoMovimento {
  const d = normalizar(descricao);
  // Na conta do cartão, "Pagamento recebido" é a própria pessoa pagando a fatura.
  if (noCartao && valorCentavos > 0 && /\b(pagamento|pagto|pgto)\b/.test(d)) return "transferencia";
  if (/\b(mesma titularidade|entre contas|contas proprias)\b/.test(d)) return "transferencia";
  if (valorCentavos < 0) return /\b(aplicacao|aplic|cdb|rdb|lci|lca|tesouro direto|investimento)\b/.test(d) ? "investimento" : "saida";
  return /\b(resgate|resg)\b/.test(d) ? "transferencia" : "entrada";
}

/**
 * De que dia o saldo inicial deve partir. O banco traz meses de antes de alguém anotar aqui: partindo do começo do
 * extrato, tudo o que andou naquele tempo faltaria na conta. Vale o dia do primeiro lançamento.
 */
export const partidaDoSaldo = (e: { inicio: string; fim: string }, primeiroLancamento: string | null): string =>
  primeiroLancamento && primeiroLancamento > e.inicio && primeiroLancamento <= e.fim ? primeiroLancamento : e.inicio;

/**
 * Saldo no começo do extrato = saldo do banco menos tudo o que andou desde então.
 * Só dá para calcular quando o saldo é do fim do período (ou depois) e os itens são todos os do arquivo.
 */
export function saldoNoInicio(e: {
  itens: { valorCentavos: number }[];
  inicio: string;
  fim: string;
  saldo: { centavos: number; data: string } | null;
}): { centavos: number; data: string } | null {
  if (!e.saldo || e.saldo.data < e.fim) return null;
  return { centavos: e.saldo.centavos - e.itens.reduce((s, i) => s + i.valorCentavos, 0), data: e.inicio };
}
