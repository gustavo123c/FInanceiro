// Conciliação: o que o banco mostra no extrato contra o que foi lançado. Puro: servidor, navegador e testes.
import type { StatusLancamento } from "@/lib/tipos-app";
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

/** Identifica cada item para que enviar o mesmo período de novo não duplique: os iguais do mesmo dia são numerados. */
export function chavesDoExtrato(itens: { data: string; valorCentavos: number; descricao: string }[]): string[] {
  const vistos = new Map<string, number>();
  return itens.map((i) => {
    const base = `${i.data}|${i.valorCentavos}|${normalizar(i.descricao)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return `${base}|${n}`;
  });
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
  "pix enviado recebido transf transferencia ted doc compra cartao debito credito pagto pagamento pag boleto conta para com ltda sa me eireli de do da dos das em no na".split(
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
  const porValor = new Map<number, (Candidato & { palavras: Set<string> })[]>();
  for (const c of candidatos) {
    if (c.status === "cancelado" || c.efeito === 0) continue;
    const l = porValor.get(c.efeito) ?? [];
    l.push({ ...c, palavras: palavras(`${c.descricao} ${c.pessoa ?? ""}`) });
    porValor.set(c.efeito, l);
  }
  const opcoes = itens.flatMap((i) => {
    const doItem = palavras(i.descricao);
    return (porValor.get(i.valorCentavos) ?? []).flatMap((c) => {
      if (negados.has(`${i.id}|${c.id}`)) return [];
      const aberto = c.status !== "pago";
      const datas = [c.data, aberto ? c.vencimento : null].filter((d): d is string => !!d);
      const dias = datas.length ? Math.min(...datas.map((d) => distancia(d, i.data))) : null;
      if (dias !== null && dias > (aberto ? DIAS_ABERTO : DIAS_PAGO)) return [];
      const nome = parecidas(doItem, c.palavras);
      const custo = (dias ?? 6) * 10 + (aberto ? 5 : 0) - (nome ? 25 : 0);
      const perto = dias !== null && (dias <= 3 || (nome && dias <= (aberto ? 10 : 5)));
      return [{ item: i.id, transacao: c.id, dias, nome, perto, custo, texto: normalizar(c.descricao) }];
    });
  });
  opcoes.sort((a, b) => a.custo - b.custo || a.item.localeCompare(b.item) || a.transacao.localeCompare(b.transacao));

  const usados = new Set<string>();
  const pares: Par[] = [];
  for (const o of opcoes) {
    if (usados.has(o.item) || usados.has(o.transacao)) continue;
    // Outro lançamento livre, diferente e quase tão provável: não dá para ter certeza sozinho.
    const rival =
      !o.nome &&
      opcoes.some((r) => r.item === o.item && r.transacao !== o.transacao && !usados.has(r.transacao) && r.texto !== o.texto && r.custo - o.custo <= 10);
    usados.add(o.item);
    usados.add(o.transacao);
    pares.push({ item: o.item, transacao: o.transacao, dias: o.dias, certeza: !rival && o.perto });
  }
  return pares;
}

/** Tipo provável de um item que ainda não foi lançado (a pessoa confere antes de salvar). */
export function tipoProvavel(valorCentavos: number, descricao: string): TipoMovimento {
  const d = normalizar(descricao);
  if (/\b(mesma titularidade|entre contas|contas proprias)\b/.test(d)) return "transferencia";
  if (valorCentavos < 0) return /\b(aplicacao|aplic|cdb|rdb|lci|lca|tesouro direto|investimento)\b/.test(d) ? "investimento" : "saida";
  return /\b(resgate|resg)\b/.test(d) ? "transferencia" : "entrada";
}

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
