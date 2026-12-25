// Leitura de planilhas (CSV e Excel) de bancos ou feitas à mão.
// Recebe as células já lidas (matriz de linhas) e devolve lançamentos para revisão.
import type { FormaPagamento, TipoMovimento } from "./tipos";
import { parseValorBR } from "./dinheiro";
import { dataReal, somarDias } from "./datas";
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

export type Celula = string | number | boolean | Date | null | undefined;

export type Campo = "data" | "descricao" | "valor" | "entrada" | "saida" | "tipo" | "categoria" | "pessoa" | "forma" | "nota";
export type MapaColunas = Partial<Record<Campo, number>>;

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

// Nomes de coluna reconhecidos (já normalizados).
const SINONIMOS: Record<Campo, string[]> = {
  data: [
    "data",
    "dia",
    "date",
    "quando",
    "data lancamento",
    "data do lancamento",
    "data da compra",
    "data movimento",
    "data mov",
    "data hora",
    "data e hora",
    "release date",
    "dt",
  ],
  descricao: [
    "descricao",
    "historico",
    "estabelecimento",
    "lancamento",
    "item",
    "titulo",
    "title",
    "nome",
    "detalhe",
    "detalhes",
    "o que",
    "memo",
    "description",
    "origem",
    "destino",
    "origem destino",
    "local",
    "transaction type",
  ],
  valor: ["valor", "quantia", "montante", "amount", "preco", "total", "transaction net amount"],
  entrada: ["entrada", "entradas", "credito", "creditos", "recebido", "recebidos", "receita", "receitas"],
  saida: ["saida", "saidas", "debito", "debitos", "despesa", "despesas", "pago", "gasto", "gastos"],
  tipo: ["tipo", "natureza", "movimento", "tipo de movimento", "entrada saida", "e s", "deb cred", "d c", "debito credito"],
  categoria: ["categoria", "category", "grupo", "classificacao"],
  pessoa: ["pessoa", "contato", "quem", "favorecido", "pagador", "beneficiario"],
  forma: [
    "forma de pagamento",
    "forma pagamento",
    "forma de pgto",
    "forma pgto",
    "forma",
    "meio de pagamento",
    "metodo de pagamento",
    "tipo de pagamento",
    "pagamento",
    "payment method",
  ],
  nota: ["nota", "notas", "observacao", "observacoes", "obs", "comentario", "comentarios", "anotacao", "anotacoes", "notes"],
};

function campoDoCabecalho(texto: string): Campo | null {
  // "Crédito (R$)" e "Valor BRL" são a mesma coluna sem a moeda.
  const n = normalizar(texto).replace(/ (r|rs|brl|em r|em reais)$/, "");
  if (!n) return null;
  for (const campo of Object.keys(SINONIMOS) as Campo[]) {
    if (SINONIMOS[campo].includes(n)) return campo;
  }
  return null;
}

/** Procura a linha de cabeçalho nas primeiras linhas e mapeia as colunas. */
export function detectarColunas(linhas: Celula[][]): { linhaCabecalho: number; mapa: MapaColunas } | null {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const mapa: MapaColunas = {};
    linhas[i].forEach((cel, col) => {
      if (typeof cel !== "string") return;
      const campo = campoDoCabecalho(cel);
      if (campo && mapa[campo] === undefined) mapa[campo] = col;
    });
    const temValor = mapa.valor !== undefined || mapa.entrada !== undefined || mapa.saida !== undefined;
    // Forma de pagamento e nota só acompanham: sozinhas com o valor, não provam que esta é a linha de títulos.
    const principais = Object.keys(mapa).filter((c) => c !== "forma" && c !== "nota").length;
    if (temValor && principais >= 2) return { linhaCabecalho: i, mapa };
  }
  return null;
}

/** Sem cabeçalho: adivinha pelas células (coluna de datas, coluna de números, coluna de textos). */
export function adivinharColunas(linhas: Celula[][], hoje: string): MapaColunas {
  const amostra = linhas.slice(0, 30);
  const largura = Math.max(0, ...amostra.map((l) => l.length));
  const mapa: MapaColunas = {};
  const pontos = (col: number, teste: (c: Celula) => boolean) => amostra.filter((l) => teste(l[col])).length;
  let melhorData = 0,
    melhorValor = 0,
    melhorTexto = 0;
  for (let col = 0; col < largura; col++) {
    const d = pontos(col, (c) => c != null && c !== "" && lerData(c, hoje) !== null);
    const v = pontos(col, (c) => typeof c === "number" || (typeof c === "string" && /\d/.test(c) && lerValor(c) !== null && lerData(c, hoje) === null));
    const t = pontos(col, (c) => typeof c === "string" && /[a-zA-ZÀ-ú]{2}/.test(c));
    if (d > melhorData) {
      melhorData = d;
      mapa.data = col;
    }
    if (v > melhorValor && col !== mapa.data) {
      melhorValor = v;
      mapa.valor = col;
    }
    if (t > melhorTexto) {
      melhorTexto = t;
      mapa.descricao = col;
    }
  }
  return mapa;
}

/** Lê uma data em qualquer formato comum. Devolve aaaa-mm-dd ou null. */
export function lerData(c: Celula, hoje: string): string | null {
  if (c == null || c === "") return null;
  if (c instanceof Date) {
    if (isNaN(c.getTime())) return null;
    return `${c.getUTCFullYear()}-${String(c.getUTCMonth() + 1).padStart(2, "0")}-${String(c.getUTCDate()).padStart(2, "0")}`;
  }
  if (typeof c === "number") {
    // Número de série do Excel (dias desde 30/12/1899), aceito entre 1954 e 2119.
    if (c > 20000 && c < 80000 && Number.isInteger(Math.floor(c))) return somarDias("1899-12-30", Math.floor(c));
    return null;
  }
  const s = String(c).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) ?? s.match(/^(20\d{2})(0[1-9]|1[0-2])([0-3]\d)$/);
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    return dataReal(iso) ? iso : null;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?(?:\s|$)/);
  if (m) {
    const dia = Number(m[1]),
      mes = Number(m[2]);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
    let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(hoje.slice(0, 4));
    let iso = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    if (!m[3] && iso > hoje) {
      ano -= 1;
      iso = `${ano}${iso.slice(4)}`;
    }
    return dataReal(iso) ? iso : null;
  }
  return null;
}

/** Lê um valor em centavos com sinal (negativo = saída). */
export function lerValor(c: Celula): number | null {
  if (c == null || c === "") return null;
  if (typeof c === "number") return Number.isFinite(c) ? Math.round(c * 100) : null;
  if (typeof c !== "string") return null;
  let s = c.trim().replace(/\s/g, "").replace(/^r\$/i, "").replace(/r\$/i, "");
  let negativo = false;
  if (s.startsWith("+")) s = s.slice(1).replace(/^r\$/i, "");
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    negativo = true;
    s = s.slice(1);
  }
  if (s.endsWith("-")) {
    negativo = true;
    s = s.slice(0, -1);
  }
  if (/^[dD]$/.test(s.slice(-1)) && /\d/.test(s.slice(-2, -1))) {
    negativo = true;
    s = s.slice(0, -1);
  }
  if (/^[cC]$/.test(s.slice(-1)) && /\d/.test(s.slice(-2, -1))) s = s.slice(0, -1);
  s = s.replace(/^r\$/i, "");
  // Formato americano "1,234.56"
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  const v = parseValorBR(s);
  if (v === null) return null;
  return negativo ? -v : v;
}

function lerTipo(c: Celula): TipoMovimento | null {
  const n = normalizar(String(c ?? ""));
  if (!n) return null;
  if (/invest|aplic|aporte|poupanca|guardei/.test(n)) return "investimento";
  if (/transf.*(propria|conta)|entre contas/.test(n)) return "transferencia";
  if (/^e$|entr|receb|receita|credito|ganho|^c$/.test(n)) return "entrada";
  if (/^s$|said|gast|despes|debito|pag|compra|^d$/.test(n)) return "saida";
  return null;
}

/** Linha que é só um título de seção ("Entradas", "Saídas", "Investimentos"). */
function secao(l: Celula[]): TipoMovimento | null {
  const preenchidas = l.filter((c) => c != null && String(c).trim() !== "");
  if (preenchidas.length !== 1 || typeof preenchidas[0] !== "string") return null;
  const t = normalizar(preenchidas[0]);
  if (/^(entradas?|recebimentos?|receitas?)$/.test(t)) return "entrada";
  if (/^(saidas?|gastos?|despesas?)$/.test(t)) return "saida";
  if (/^(investimentos?|aplicacoes)$/.test(t)) return "investimento";
  return null;
}

const titulo = (c: Celula) => (c instanceof Date ? "" : String(c ?? "").trim());

/** "Pix", "Cartão de débito", "Débito automático"... O que não se reconhece fica em branco. */
export function lerForma(c: Celula): FormaPagamento | null {
  const palavras = normalizar(titulo(c)).split(" ");
  const tem = (...ps: string[]) => ps.some((p) => palavras.includes(p));
  if (tem("pix")) return "pix";
  if (tem("boleto", "boletos")) return "boleto";
  if (tem("debito")) return "debito";
  if (tem("credito", "cartao")) return "credito";
  if (tem("dinheiro", "especie")) return "dinheiro";
  if (tem("outra", "outro", "outros")) return "outro";
  return null;
}

/** O Excel recebe um apóstrofo antes de textos que pareceriam fórmula; na volta ele sai. */
const semApostrofo = (t: string) => t.replace(/^'(?=[=+\-@])/, "");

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

/** Lê CSV com separador ; , ou tab e aspas. */
export function lerCSV(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "");
  // O separador é o que mais se repete igual linha a linha: o começo do arquivo costuma ter só o nome do banco.
  const amostra = t
    .split(/\r?\n/, 40)
    .map((l) => l.replace(/"[^"]*"/g, ""))
    .filter((l) => l.trim());
  const pontos = (sep: string) => {
    const linhasPorQuantidade = new Map<number, number>();
    for (const l of amostra) {
      const n = l.split(sep).length - 1;
      if (n) linhasPorQuantidade.set(n, (linhasPorQuantidade.get(n) ?? 0) + 1);
    }
    return Math.max(0, ...[...linhasPorQuantidade].map(([n, linhas]) => linhas + n / 1000));
  };
  const sep = [";", "\t", ","].sort((a, b) => pontos(b) - pontos(a))[0];
  const linhas: string[][] = [];
  let linha: string[] = [];
  let cel = "";
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') {
        cel += '"';
        i++;
      } else if (ch === '"') aspas = false;
      else cel += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) {
      linha.push(cel);
      cel = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      linha.push(cel);
      linhas.push(linha);
      linha = [];
      cel = "";
    } else cel += ch;
  }
  if (cel !== "" || linha.length) {
    linha.push(cel);
    linhas.push(linha);
  }
  return linhas.map((l) => l.map((c) => c.trim()));
}
