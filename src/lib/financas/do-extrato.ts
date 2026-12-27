// O item do extrato que vira lançamento: a linha gravada e quando isso pode acontecer sem a pessoa conferir. Puro.
import { categoriaDaLista, comNomesDasCategorias, ehPagamentoDeFatura, sugerirCategoria, type RegraCategorizacao } from "./categorias";
import { tipoProvavel } from "./conciliacao";
import { chaveDuplicata, normalizar } from "./texto";
import type { TipoMovimento } from "./tipos";

export interface ItemDoBanco {
  id: string;
  contaId: string;
  data: string;
  /** com sinal */
  valorCentavos: number;
}

export function linhaDoExtrato(
  id: string,
  i: ItemDoBanco,
  p: { tipo: TipoMovimento; descricao: string; categoriaId: string | null; outraContaId: string | null },
) {
  const valor = Math.abs(i.valorCentavos);
  const entrou = i.valorCentavos > 0;
  const transferencia = p.tipo === "transferencia";
  const outra = transferencia && p.outraContaId !== i.contaId ? p.outraContaId : null;
  const contaId = transferencia && entrou ? outra : i.contaId;
  return {
    id,
    tipo: p.tipo,
    valor_centavos: valor,
    data: i.data,
    descricao: p.descricao,
    descricao_normalizada: normalizar(p.descricao),
    conta_id: contaId,
    conta_destino_id: transferencia ? (entrou ? i.contaId : outra) : null,
    categoria_id: p.tipo === "saida" ? p.categoriaId : null,
    eh_pagamento_fatura: p.tipo === "saida" && ehPagamentoDeFatura(p.descricao),
    chave_dedup: chaveDuplicata({ data: i.data, valorCentavos: valor, descricao: p.descricao, contaId }),
  };
}

/** Algo do Saldo que pode ser a mesma compra. */
export interface Parecido {
  valorCentavos: number;
  /** As datas que ele tem: a do lançamento, o vencimento, a próxima da conta fixa. Nenhuma: pode ser de qualquer dia. */
  datas: string[];
  /** Já ligado a outro item do banco */
  ligado: boolean;
}

/** Os mesmos 20 dias em que a Conciliação ainda oferece uma conta em aberto. */
const DIAS_PARECIDO = 20;
const distancia = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

const podeSer = (i: ItemDoBanco, p: Parecido) =>
  p.valorCentavos === -i.valorCentavos &&
  // O que já tem par no banco só preocupa no mesmo dia ou no vizinho: pode ser a mesma compra com o texto corrigido.
  (p.datas.length ? p.datas.some((d) => distancia(d, i.data) <= (p.ligado ? 1 : DIAS_PARECIDO)) : !p.ligado);

/** "Pix enviado Ana Souza" para a própria Ana Souza é dinheiro trocando de conta, não gasto. */
function paraSiMesmo(descricao: string, nomes: string[]): boolean {
  const d = new Set(normalizar(descricao).split(" "));
  return nomes.some((n) => {
    const partes = [...new Set(normalizar(n).split(" "))].filter((p) => p.length > 2);
    return partes.length > 1 && partes.filter((p) => d.has(p)).length > 1;
  });
}

/**
 * Os itens que podem virar lançamento sozinhos: só gastos, do dia combinado em diante, sem nada parecido no Saldo.
 * Na dúvida o item fica de fora e espera na Conciliação.
 */
export function lancaveis<T extends ItemDoBanco & { descricao: string }>(itens: T[], desde: string, parecidos: Parecido[], nomes: string[]): T[] {
  return itens.filter(
    (i) =>
      i.valorCentavos < 0 &&
      i.data >= desde &&
      tipoProvavel(i.valorCentavos, i.descricao) === "saida" &&
      !ehPagamentoDeFatura(i.descricao) &&
      !paraSiMesmo(i.descricao, nomes) &&
      !parecidos.some((p) => podeSer(i, p)),
  );
}

/** A categoria de um item do banco: o que a pessoa ensinou, o nome das categorias dela e, depois, as palavras conhecidas. */
export function categoriaSugerida(descricao: string, regras: RegraCategorizacao[], categorias: { id: string; nome: string }[]): string | null {
  const nomes = categorias.map((c) => c.nome);
  const nome = categoriaDaLista(sugerirCategoria(descricao, comNomesDasCategorias(regras, nomes)), nomes);
  return categorias.find((c) => c.nome === nome)?.id ?? null;
}
