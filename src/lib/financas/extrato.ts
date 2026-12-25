// Formato único das transações do banco. OFX, CSV e provedores bancários viram isto antes de qualquer regra.
import { adivinharColunas, lerData, lerValor, pareceFatura, type Celula } from "./planilha";
import { normalizar } from "./texto";

export interface TransacaoExtrato {
  data: string;
  /** centavos: positivo entrou na conta, negativo saiu */
  valorCentavos: number;
  descricao: string;
  /** Código do provedor, quando é único e estável. Arquivos não trazem um confiável (há bancos que repetem o FITID). */
  externoId?: string;
}

/** O motivo nunca traz o conteúdo da linha: ele vai para o histórico. */
export interface ErroLinha {
  linha: number;
  motivo: string;
}

export interface ExtratoLido {
  itens: TransacaoExtrato[];
  inicio: string;
  fim: string;
  /** Saldo que o banco informou, se informou */
  saldo: { centavos: number; data: string } | null;
  /** "Banco 341 · final 1234" */
  contaBanco: string | null;
  erros: ErroLinha[];
}

export const MAX_ITENS_EXTRATO = 5000;
const LIMITE_VALOR = 100_000_000_00;

export function dataReal(iso: string | null | undefined): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "1990") return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso);
}

/** Confere e padroniza uma transação, venha de onde vier. Devolve o motivo quando não serve. */
export function normalizarTransacao(t: {
  data: string | null;
  valorCentavos: number | null;
  descricao: string | null | undefined;
  externoId?: string | null;
}): TransacaoExtrato | string {
  if (!dataReal(t.data)) return "Data inválida ou ausente";
  if (t.valorCentavos === null || !Number.isSafeInteger(t.valorCentavos)) return "Valor inválido ou ausente";
  if (t.valorCentavos === 0) return "Valor zerado";
  if (Math.abs(t.valorCentavos) > LIMITE_VALOR) return "Valor alto demais";
  const descricao = (t.descricao ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Lançamento";
  return { data: t.data, valorCentavos: t.valorCentavos, descricao, ...(t.externoId && { externoId: t.externoId.slice(0, 200) }) };
}

/** Alguns bancos põem o saldo no meio dos lançamentos ("Saldo anterior", "S A L D O"): não é dinheiro que andou. */
export function ehLinhaDeSaldo(descricao: string): boolean {
  return /^(saldo( (do )?(anterior|dia|atual|final|inicial|total|disponivel|em conta|bloqueado).*)?|s a l d o.*)$/.test(normalizar(descricao));
}

/** data|valor|descrição: o banco numera os iguais, então duas tarifas iguais no mesmo dia continuam duas. */
export const baseDoItem = (i: TransacaoExtrato) => `${i.data}|${i.valorCentavos}|${normalizar(i.descricao)}`;

// ---------------------------------------------------------------- CSV
export type CampoCSV = "data" | "descricao" | "valor" | "entrada" | "saida" | "saldo" | "natureza";
export type MapaCSV = Partial<Record<CampoCSV, number>>;

const NOMES: Record<CampoCSV, RegExp> = {
  data: /^(data|date|dia|dt|release date)\b/,
  descricao: /^(descricao|historico|lancamento|memo|description|detalhes?|titulo|title|estabelecimento|complemento|transaction type)\b/,
  valor: /^(valor|amount|quantia|montante|transaction net amount)\b/,
  entrada: /^(entradas?|creditos?|valor (do )?credito|credit)\b/,
  saida: /^(saidas?|debitos?|valor (do )?debito|debit)\b/,
  saldo: /^(saldo|balance|partial balance)\b/,
  natureza: /^(deb cred|d c|debito credito|natureza)$/,
};

/** Acha a linha de cabeçalho e as colunas. Sem cabeçalho, devolve -1 e o mapa vazio para a pessoa preencher. */
export function detectarColunasExtrato(linhas: Celula[][]): { linhaCabecalho: number; mapa: MapaCSV } {
  for (let i = 0; i < Math.min(linhas.length, 25); i++) {
    const mapa: MapaCSV = {};
    linhas[i].forEach((c, col) => {
      const n = normalizar(String(c ?? ""));
      const campo = NOMES.natureza.test(n) ? "natureza" : (Object.keys(NOMES) as CampoCSV[]).find((k) => NOMES[k].test(n));
      if (campo && mapa[campo] === undefined) mapa[campo] = col;
    });
    if (mapa.data !== undefined && (mapa.valor !== undefined || mapa.entrada !== undefined || mapa.saida !== undefined)) return { linhaCabecalho: i, mapa };
  }
  // O CSV de alguns bancos já começa nos lançamentos.
  const { data, valor, descricao } = adivinharColunas(linhas, "2099-12-31");
  const serve = (l: Celula[]) => data !== undefined && valor !== undefined && lerData(l[data], "2099-12-31") !== null && lerValor(l[valor]) !== null;
  if (linhas.length && serve(linhas[0]) && linhas.filter(serve).length >= linhas.length * 0.7) return { linhaCabecalho: -1, mapa: { data, valor, descricao } };
  return { linhaCabecalho: -1, mapa: {} };
}

/** O arquivo é a fatura do cartão (a compra vem positiva)? Então o sinal precisa ser trocado. */
export function sinalTrocado(linhas: Celula[][], o: { mapa: MapaCSV; linhaCabecalho: number }): boolean {
  const { valor, descricao, natureza } = o.mapa;
  if (valor === undefined || natureza !== undefined) return false;
  const itens = linhas
    .slice(o.linhaCabecalho + 1)
    .map((l) => ({ descricao: descricao === undefined ? "" : String(l[descricao] ?? ""), valor: lerValor(l[valor]) ?? 0 }))
    .filter((i) => i.valor !== 0);
  return pareceFatura(linhas[o.linhaCabecalho] ?? [], itens);
}

export const mapaCompleto = (m: MapaCSV) => m.data !== undefined && (m.valor !== undefined || m.entrada !== undefined || m.saida !== undefined);

const vazia = (c: Celula) => c == null || String(c).trim() === "";

/** Lê as linhas com o mapa escolhido. Cada linha que não serve vira um erro com o número dela no arquivo. */
export function lerExtratoCSV(linhas: Celula[][], o: { mapa: MapaCSV; linhaCabecalho: number; hoje: string; inverter?: boolean }): ExtratoLido | null {
  const { mapa } = o;
  if (!mapaCompleto(mapa)) return null;
  const celula = (l: Celula[], campo: CampoCSV) => (mapa[campo] === undefined ? null : l[mapa[campo]!]);
  const itens: TransacaoExtrato[] = [];
  const erros: ErroLinha[] = [];
  const saldos: { data: string; centavos: number; valor: number }[] = [];
  const cabecalho = o.linhaCabecalho >= 0 ? linhas[o.linhaCabecalho].join("|") : null;

  for (let i = o.linhaCabecalho + 1; i < linhas.length; i++) {
    const l = linhas[i];
    if (l.every(vazia) || l.join("|") === cabecalho) continue;
    const descricao = String(celula(l, "descricao") ?? "").trim();
    const data = lerData(celula(l, "data"), o.hoje);
    if (ehLinhaDeSaldo(descricao)) continue;
    // Rodapé de total.
    if (
      data === null &&
      /^(total|subtotal|saldo)\b/.test(
        normalizar(
          l
            .map((c) => String(c ?? ""))
            .join(" ")
            .trim(),
        ),
      )
    )
      continue;

    let valor: number | null = null;
    const entrada = lerValor(celula(l, "entrada"));
    const saida = lerValor(celula(l, "saida"));
    if (entrada) valor = Math.abs(entrada);
    else if (saida) valor = -Math.abs(saida);
    else if (mapa.valor !== undefined) valor = lerValor(celula(l, "valor"));
    else if (entrada === 0 || saida === 0) valor = 0;
    // Coluna só com D ou C, e o valor sem sinal.
    const natureza = normalizar(String(celula(l, "natureza") ?? ""));
    if (valor !== null && /^(d|deb|debito)$/.test(natureza)) valor = -Math.abs(valor);
    if (valor !== null && o.inverter) valor = -valor;

    const t = normalizarTransacao({ data, valorCentavos: valor, descricao });
    if (typeof t === "string") {
      erros.push({ linha: i + 1, motivo: t });
      continue;
    }
    itens.push(t);
    const saldo = lerValor(celula(l, "saldo"));
    if (saldo !== null) saldos.push({ data: t.data, centavos: saldo, valor: t.valorCentavos });
  }
  if (!itens.length) return { itens, inicio: o.hoje, fim: o.hoje, saldo: null, contaBanco: null, erros };
  const dias = itens.map((i) => i.data).sort();
  // Saldo do fim do período: a última linha do último dia (ou a primeira, se o arquivo vem do mais novo para o mais velho).
  const doFim = saldos.filter((s) => s.data === dias.at(-1));
  // Num dia só, a data não diz a ordem; o saldo diz: do mais novo para o mais velho, cada linha é a de baixo mais o valor dela.
  const decrescente =
    itens[0].data === itens.at(-1)!.data
      ? doFim.length > 1 && doFim.every((s, i) => i === doFim.length - 1 || s.centavos === doFim[i + 1].centavos + s.valor)
      : itens[0].data > itens.at(-1)!.data;
  const ultimo = decrescente ? doFim[0] : doFim.at(-1);
  return {
    itens,
    inicio: dias[0],
    fim: dias.at(-1)!,
    saldo: ultimo ? { centavos: ultimo.centavos, data: ultimo.data } : null,
    contaBanco: null,
    erros,
  };
}
