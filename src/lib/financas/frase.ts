// O lançamento escrito como frase: "Em Transporte, hoje, saiu de Conta corrente, no Pix".
// Cada palavra sublinhada na tela é uma escolha; aqui ficam só as regras, sem tela.
import type { RegraCategorizacao } from "./categorias";
import { formatarData, somarDias } from "./datas";
import { lerDivida, numerosPorExtenso } from "./fala";
import { normalizar } from "./texto";
import { interpretarTexto, type LancamentoInterpretado } from "./texto-livre";
import type { FormaPagamento, TipoMovimento } from "./tipos";

export type Palavra = "categoria" | "data" | "conta" | "destino" | "forma" | "parcelas" | "pessoa";

export interface Parte {
  /** Texto fixo que liga as escolhas, ou o que a escolha diz agora. */
  texto: string;
  palavra?: Palavra;
  /** Ainda não escolhida: aparece como pergunta. */
  vazia?: boolean;
  /** Pontuação colada no fim. */
  depois?: string;
}

export interface EstadoFrase {
  tipo: TipoMovimento;
  data: string | null;
  hoje: string;
  categoria: string | null;
  conta: string | null;
  destino: string | null;
  forma: FormaPagamento | null;
  /** null: este lançamento não aceita parcelas */
  parcelas: number | null;
  pessoa: string;
  /** Ainda não foi paga: a data é o vencimento. */
  aberta?: boolean;
}

const COMO: Record<FormaPagamento, string> = {
  pix: "no Pix",
  credito: "no crédito",
  debito: "no débito",
  dinheiro: "em dinheiro",
  boleto: "no boleto",
  outro: "de outra forma",
};

export function dizerData(data: string | null, hoje: string): string {
  if (!data) return "sem data certa";
  if (data === hoje) return "hoje";
  if (data === somarDias(hoje, -1)) return "ontem";
  if (data === somarDias(hoje, 1)) return "amanhã";
  return data.slice(0, 4) === hoje.slice(0, 4) ? `em ${formatarData(data).slice(0, 5)}` : `em ${formatarData(data)}`;
}

/** Conta que ainda não foi paga: "vence amanhã"; o que vão pagar: "até 05/01". */
export const dizerVencimento = (tipo: TipoMovimento, data: string | null, hoje: string): string =>
  tipo === "entrada" ? `até ${dizerData(data, hoje).replace(/^em /, "")}` : `vence ${dizerData(data, hoje)}`;

/** O dia do lançamento lido, como a tela diz antes de salvar. */
export const dizerQuando = (l: { tipo: TipoMovimento; data: string | null; vencimento: string | null }, hoje: string): string =>
  l.vencimento ? dizerVencimento(l.tipo, l.vencimento, hoje) : dizerData(l.data, hoje);

export function montarFrase(e: EstadoFrase): Parte[] {
  const data: Parte = { palavra: "data", texto: e.aberta ? dizerVencimento(e.tipo, e.data, e.hoje) : dizerData(e.data, e.hoje), depois: "," };
  const conta: Parte = { palavra: "conta", texto: e.conta ?? "qual conta?", vazia: !e.conta };
  const forma: Parte = { palavra: "forma", texto: e.forma ? COMO[e.forma] : e.aberta ? "como vai pagar?" : "como pagou?", vazia: !e.forma };
  const categoria: Parte = { palavra: "categoria", texto: e.categoria ?? "qual categoria?", vazia: !e.categoria };
  const pessoa = (com: string, pergunta: string): Parte => ({ palavra: "pessoa", texto: e.pessoa ? `${com} ${e.pessoa}` : pergunta, vazia: !e.pessoa });

  switch (e.tipo) {
    case "transferencia":
      return [
        { texto: "De" },
        conta,
        { texto: "para" },
        { palavra: "destino", texto: e.destino ?? "qual conta?", vazia: !e.destino, depois: "," },
        { ...data, depois: "" },
      ];
    case "investimento":
      return [{ texto: "Investido" }, data, { texto: "saiu de" }, { ...conta, depois: "," }, forma];
    case "entrada":
      return [
        { texto: e.aberta ? "A receber" : "Entrou" },
        data,
        { texto: "em" },
        { ...conta, depois: "," },
        { ...pessoa("de", "de quem?"), depois: "," },
        { ...forma, texto: e.forma ? forma.texto : e.aberta ? "como vai receber?" : "como recebeu?", depois: "," },
        categoria,
      ];
    case "saida":
      return [
        { texto: "Em" },
        { ...categoria, depois: "," },
        data,
        { texto: e.aberta ? "sai de" : "saiu de" },
        { ...conta, depois: "," },
        { ...forma, depois: "," },
        ...(e.parcelas === null ? [] : [{ palavra: "parcelas" as const, texto: e.parcelas > 1 ? `em ${e.parcelas}×` : "à vista", depois: "," }]),
        pessoa("com", "com alguém?"),
      ];
  }
}

export interface FraseLida extends Omit<LancamentoInterpretado, "data"> {
  /** null: dívida sem dia certo ("Caio me deve 50"), que fica na espera */
  data: string | null;
  valorCentavos: number;
  parcelas: number;
}

const VEZES = /(?:^|\s)(?:em\s+|de\s+)?(\d{1,2})\s?(?:x|vezes)(?=\s|$)/i;

const MOEDA = /\b(reais|real|centavos?|contos?|pilas?)\b/i;
const NUMERO_NO_FIM = /\d(\s+(hoje|ontem|anteontem|em\s+\d+\s*(x|vezes)|(no|em)\s+(pix|cr[eé]dito|d[eé]bito|boleto|dinheiro)))*[.!]?$/i;

/**
 * Lê "uber 24,50 ontem", "geladeira 3000 em 10x" ou "Caio me deve 50". Só vale quando há um valor na frase:
 * sem ele, o texto é apenas a descrição. `tipoEscolhido` é a aba marcada, que um verbo ("recebi") pode trocar.
 * Número por extenso só conta com "reais" ou "centavos" junto: "Dois Irmãos" é um nome.
 */
export function lerFrase(texto: string, tipoEscolhido: TipoMovimento, hoje: string, regras: RegraCategorizacao[] = []): FraseLida | null {
  return ler(texto, tipoEscolhido, hoje, regras) ?? (MOEDA.test(texto) ? ler(numerosPorExtenso(texto), tipoEscolhido, hoje, regras) : null);
}

/** Para quem ditou: "uber vinte e quatro" também vale, desde que o número feche a frase. "Uma pizza" continua sem valor. */
export function lerFraseFalada(texto: string, tipoEscolhido: TipoMovimento, hoje: string, regras: RegraCategorizacao[] = []): FraseLida | null {
  const lida = lerFrase(texto, tipoEscolhido, hoje, regras);
  if (lida) return lida;
  const escrita = numerosPorExtenso(texto);
  return NUMERO_NO_FIM.test(escrita) ? ler(escrita, tipoEscolhido, hoje, regras) : null;
}

function ler(texto: string, tipoEscolhido: TipoMovimento, hoje: string, regras: RegraCategorizacao[]): FraseLida | null {
  const vezes = texto.match(VEZES);
  const parcelas = vezes && Number(vezes[1]) >= 2 && Number(vezes[1]) <= 24 ? Number(vezes[1]) : 1;
  const frase = (parcelas > 1 ? texto.replace(VEZES, " ") : texto).trim().replace(/[.!]+$/, "");
  const divida = lerDivida(frase);
  const r = interpretarTexto(divida?.texto ?? frase, hoje, regras);
  if (!r || r.valorCentavos === null || r.valorCentavos <= 0) return null;
  // "10x de 300" é o valor da parcela; "3000 em 10x" é o total.
  const porParcela = parcelas > 1 && /\d\s?(?:x|vezes)\s+de\s+(?:r\$\s*)?\d/i.test(texto);
  const valorCentavos = r.valorCentavos * (porParcela ? parcelas : 1);
  if (divida)
    return {
      ...r,
      valorCentavos,
      tipo: divida.tipo,
      // "Caio me deve 50" não tem dia; "Caio me deve 50 até sexta" tem.
      data: r.vencimento,
      pessoa: divida.pessoa,
      descricao: r.descricao || divida.pessoa,
      categoria: divida.tipo === "saida" ? r.categoria : null,
      parcelas: 1,
    };
  const tipo = r.tipo === "saida" ? tipoEscolhido : r.tipo;
  return {
    ...r,
    valorCentavos,
    tipo,
    categoria: tipo === "saida" ? r.categoria : null,
    // "Gasto" é o nome que sobra quando a frase só tem o valor: numa entrada ele não faz sentido.
    descricao: tipo !== r.tipo && r.descricao === "Gasto" ? "" : r.descricao,
    parcelas: tipo === "saida" ? parcelas : 1,
  };
}

const PERGUNTA =
  /^(e )?(quant[oa]s?|qua(l|is)|quem|onde|como (estou|vou|posso|foi|esta|fechar?)|quando|posso|devo|da pra|em (que|qual)|(o )?que|por que|porque|gastei (mais|menos))\b/;

/** "quanto gastei com uber" ou "posso gastar 200?" são perguntas, mesmo com um valor no meio. */
export const ehPergunta = (texto: string): boolean => /\?\s*$/.test(texto) || PERGUNTA.test(normalizar(texto));

/** O que a busca oferece fazer com o texto. Só números continuam sendo busca: podem ser um valor procurado. */
export function intencaoDaBusca(texto: string, hoje: string, regras: RegraCategorizacao[] = []): { pergunta: true } | { lancar: FraseLida } | null {
  const t = texto.trim();
  if (t.length < 3 || !/\p{L}{2}/u.test(t)) return null;
  if (ehPergunta(t)) return { pergunta: true };
  const lida = lerFrase(t, "saida", hoje, regras);
  return lida && { lancar: lida };
}
