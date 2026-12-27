// Leitura de planilhas (CSV e Excel) de bancos ou feitas à mão.
// Recebe as células já lidas (matriz de linhas) e devolve lançamentos para revisão.
import type { FormaPagamento, TipoMovimento } from "./tipos";
import { lerData, lerForma, lerTipo, lerValor, secao, semApostrofo, titulo, type Celula } from "./planilha-celulas";
import type { MapaColunas } from "./planilha-colunas";
import { ehLinhaDeSaldo, ehLinhaDeTotal } from "./rodape";
import {
  CATEGORIAS_PADRAO,
  categoriaDaLista,
  ehPagamentoDeFatura,
  padronizarCategoria,
  sugerirCategoria,
  CATEGORIA_CARTAO,
  CATEGORIA_PESSOAS,
  type RegraCategorizacao,
} from "./categorias";
import { capitalizar, chaveDuplicata, normalizar } from "./texto";

export type Aviso = "valor_ilegivel" | "data_nao_encontrada" | "duplicata" | "duplicata_no_arquivo";

export const TEXTO_AVISO: Record<Aviso, string> = {
  valor_ilegivel: "Valor ilegível",
  data_nao_encontrada: "Data não encontrada",
  duplicata: "Possível duplicata",
  duplicata_no_arquivo: "Repetido na planilha",
};

export interface ItemImportado {
  linha: number; // número da linha na planilha (1 = primeira)
  data: string | null;
  descricao: string;
  valorCentavos: number | null;
  tipo: TipoMovimento;
  categoria: string | null;
  pessoa: string | null;
  formaPagamento: FormaPagamento | null;
  observacao: string | null;
  ehPagamentoFatura: boolean;
  avisos: Aviso[];
}

export type SentidoPositivo = "saida" | "entrada";

export interface OpcoesLeitura {
  hoje: string;
  mapa: MapaColunas;
  linhaCabecalho: number; // -1 = sem cabeçalho
  sentidoPositivo: SentidoPositivo;
  categorias: string[];
  regras?: RegraCategorizacao[];
}

const RE_PAGAMENTO = /\b(pagamentos?|pagto|pgto)\b/;
const RE_ABATE_FATURA = /\b(pagamentos?|pagto|pgto|estornos?|creditos?|devoluc\w*|reembolso|descontos?|cashback|ajuste|cancelamento)\b/;
const RE_RECEBIDO = /\b(recebid[oa]s?|salario|remuneracao|proventos?|depositos?|rendimentos?|resgates?|pix|ted|cred)\b/;

/**
 * Na fatura do cartão a compra vem positiva e o pagamento negativo, ao contrário da conta. Só diz que sim quando os
 * negativos são todos pagamento ou estorno, nada positivo parece dinheiro recebido e o arquivo tem cara de cartão.
 */
export function pareceFatura(cabecalho: Celula[], itens: { descricao: string; valor: number }[]): boolean {
  const nomes = cabecalho.map((c) => normalizar(String(c ?? "")));
  const desc = itens.map((i) => ({ d: normalizar(i.descricao), positivo: i.valor > 0 }));
  const abates = desc.filter((i) => !i.positivo);
  return (
    desc.some((i) => i.positivo) &&
    !desc.some((i) => i.positivo && RE_RECEBIDO.test(i.d)) &&
    abates.every((i) => RE_ABATE_FATURA.test(i.d)) &&
    (abates.some((i) => /\bpagamentos? (recebido|valido)/.test(i.d)) ||
      nomes.some((n) => /^(estabelecimento|parcelas?|portador|final do cartao|cartao)\b/.test(n)) ||
      (nomes.includes("title") && nomes.includes("amount")))
  );
}

/** Escolhe o sentido dos valores positivos: se a planilha tem negativos, positivo = entrada, a não ser na fatura do cartão. */
export function sentidoProvavel(linhas: Celula[][], mapa: MapaColunas, linhaCabecalho: number): SentidoPositivo {
  if (mapa.valor === undefined) return "saida";
  const itens = linhas
    .slice(linhaCabecalho + 1)
    .map((l) => ({ descricao: mapa.descricao === undefined ? "" : String(l[mapa.descricao] ?? ""), valor: lerValor(l[mapa.valor!]) ?? 0 }))
    .filter((i) => i.valor !== 0);
  if (!itens.some((i) => i.valor < 0)) return "saida";
  return pareceFatura(linhas[linhaCabecalho] ?? [], itens) ? "saida" : "entrada";
}

export function lerPlanilha(linhas: Celula[][], o: OpcoesLeitura): ItemImportado[] {
  const { mapa } = o;
  const itens: ItemImportado[] = [];
  const cabecalhoNorm = o.linhaCabecalho >= 0 ? linhas[o.linhaCabecalho].map((c) => normalizar(titulo(c))).join("|") : null;
  // Arquivo exportado pelo próprio site: "Transferência" é entre contas (num banco, costuma ser um Pix para alguém).
  const doSaldo = mapa.tipo !== undefined && !!cabecalhoNorm && /\|empreendimento\|centro de custo\|/.test(cabecalhoNorm);
  let tipoDaSecao: TipoMovimento | null = null;
  // Título de seção acima do cabeçalho ("Entradas" na linha 1, cabeçalho na 2)
  for (let i = 0; i < o.linhaCabecalho; i++) tipoDaSecao = secao(linhas[i] ?? []) ?? tipoDaSecao;

  for (let i = o.linhaCabecalho + 1; i < linhas.length; i++) {
    const l = linhas[i] ?? [];
    const preenchidas = l.filter((c) => c != null && String(c).trim() !== "");
    if (!preenchidas.length) continue;

    // Cabeçalho repetido no meio da planilha
    if (cabecalhoNorm && l.map((c) => normalizar(titulo(c))).join("|") === cabecalhoNorm) continue;

    // Título de seção: "Entradas", "Saídas", "Investimentos"
    const s = secao(l);
    if (s) {
      tipoDaSecao = s;
      continue;
    }

    const descricaoBruta = mapa.descricao !== undefined ? semApostrofo(titulo(l[mapa.descricao])) : "";
    const descNorm = normalizar(descricaoBruta);
    // Rodapé e linhas de saldo: a palavra pode estar na coluna da data ("Total;;;2.500,00").
    if (ehLinhaDeSaldo(descricaoBruta) || ehLinhaDeTotal(descricaoBruta)) continue;
    const data = mapa.data !== undefined ? lerData(l[mapa.data], o.hoje) : null;
    // Sem data, "Total alguma coisa" é soma; com data, é um gasto num lugar com esse nome.
    if (!data && /^(total|saldo|subtotal)\b/.test(descNorm || normalizar(titulo(preenchidas[0])))) continue;

    // Valor e tipo
    let valor: number | null = null;
    let tipo: TipoMovimento | null = mapa.tipo !== undefined ? lerTipo(l[mapa.tipo]) : null;
    if (doSaldo && normalizar(titulo(l[mapa.tipo!])) === "transferencia") tipo = "transferencia";
    const celulaValor = mapa.valor !== undefined ? l[mapa.valor] : null;
    const temAlgumValor =
      (celulaValor != null && celulaValor !== "") ||
      (mapa.entrada !== undefined && l[mapa.entrada] != null && l[mapa.entrada] !== "") ||
      (mapa.saida !== undefined && l[mapa.saida] != null && l[mapa.saida] !== "");

    if (mapa.entrada !== undefined || mapa.saida !== undefined) {
      const e = mapa.entrada !== undefined ? lerValor(l[mapa.entrada]) : null;
      const s = mapa.saida !== undefined ? lerValor(l[mapa.saida]) : null;
      if (e) {
        valor = Math.abs(e);
        tipo ??= "entrada";
      } else if (s) {
        valor = Math.abs(s);
        tipo ??= "saida";
      }
    }
    if (valor === null && mapa.valor !== undefined) {
      const v = lerValor(celulaValor);
      if (v !== null && v !== 0) {
        valor = Math.abs(v);
        if (!tipo && !tipoDaSecao) {
          // Pagar a fatura não é ganho: na fatura do cartão o pagamento vem negativo.
          if (v < 0) tipo = o.sentidoPositivo === "entrada" ? "saida" : RE_PAGAMENTO.test(descNorm) ? "transferencia" : "entrada";
          else tipo = o.sentidoPositivo;
        }
      }
    }
    tipo ??= tipoDaSecao ?? "saida";

    if (!descricaoBruta && !temAlgumValor) continue;

    const avisos: Aviso[] = [];
    if (valor === null) avisos.push("valor_ilegivel");
    if (!data) avisos.push("data_nao_encontrada");

    const pessoaBruta = mapa.pessoa !== undefined ? titulo(l[mapa.pessoa]) : "";
    const pessoa = pessoaBruta ? capitalizar(pessoaBruta.toLowerCase()) : null;
    const descricao = descricaoBruta || pessoa || (tipo === "entrada" ? "Entrada" : tipo === "investimento" ? "Investimento" : "Gasto");

    const fatura = tipo === "saida" && ehPagamentoDeFatura(descricao);
    let categoria: string | null = null;
    if (tipo === "saida") {
      const lida = sugerirCategoria(descricao, o.regras);
      // Uma que não existe só é criada se for das que o site já traz, ou se a pessoa já a usou.
      const conhecida = CATEGORIAS_PADRAO.some((c) => c.nome === lida) || o.regras?.some((r) => r.categoria === lida);
      const sugestao = categoriaDaLista(lida, o.categorias) ?? (conhecida ? lida : null);
      const daPlanilha = mapa.categoria !== undefined ? titulo(l[mapa.categoria]) : "";
      categoria =
        (fatura ? CATEGORIA_CARTAO : null) ??
        (daPlanilha ? (padronizarCategoria(daPlanilha, o.categorias) ?? capitalizar(daPlanilha.toLowerCase())) : null) ??
        sugestao ??
        (pessoa ? CATEGORIA_PESSOAS : null);
    }

    const formaPagamento = mapa.forma !== undefined && tipo !== "transferencia" ? lerForma(l[mapa.forma]) : null;
    const observacao = (mapa.nota !== undefined && semApostrofo(titulo(l[mapa.nota])).slice(0, 500)) || null;
    itens.push({ linha: i + 1, data, descricao, valorCentavos: valor, tipo, categoria, pessoa, formaPagamento, observacao, ehPagamentoFatura: fatura, avisos });
  }

  // Repetidos dentro da própria planilha
  const vistos = new Map<string, number>();
  for (const it of itens) {
    if (it.valorCentavos === null) continue;
    const k = chaveDuplicata({ data: it.data, valorCentavos: it.valorCentavos, descricao: it.descricao });
    const n = (vistos.get(k) ?? 0) + 1;
    vistos.set(k, n);
    if (n > 1) it.avisos.push("duplicata_no_arquivo");
  }
  return itens;
}
