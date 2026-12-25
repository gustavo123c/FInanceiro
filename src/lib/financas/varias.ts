// "gás 110 e água 20": mais de uma compra escrita na mesma frase. Sem isto, só a última seria lançada.
import type { RegraCategorizacao } from "./categorias";
import { parseValorBR } from "./dinheiro";
import { lerDivida, numerosPorExtenso } from "./fala";
import { lerFrase, type FraseLida } from "./frase";
import { juntarCentavos } from "./texto-livre";
import { normalizar } from "./texto";
import type { TipoMovimento } from "./tipos";

/** Mais que isso parece um texto colado, e não uma frase. */
const MAX = 12;
const SEPARADOR = /(\s+e\s+|\s*[,;]\s+|\s*;|\s+\+\s*|\s*\n\s*)/i;

const DIA =
  "(?:(?:vence|ate) )?(?:hoje|hj|ontem|anteontem|amanha|(?:n[oa] )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?|(?:no )?dia \\d{1,2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)";
const FORMA = "(?:(?:no|na|em|via|de) )?(?:pix|cartao|credito|debito|dinheiro|especie|boleto)";
/** Tudo o que pode vir depois do valor sem que ele deixe de ser o valor: "50 no pix ontem", "3000 em 10x". */
const SO_ACOMPANHA = new RegExp(`^(?:${DIA}|${FORMA}|reais|real|contos?|pilas?|(?:do )?mes que vem|(?:em )?\\d{1,2} ?(?:x|vezes))(?: |$)`);
const LUGAR = /^(?:no|na|nos|nas|em|com|do|da|dos|das|pro|pra|para)\s+\S/;
const VERBO = /^(?:recebi|ganhei|vendi|investi|apliquei|guardei|paguei|gastei|comprei|mandei|enviei|transferi|dei|devo)$/;
/** Estes valem para o que vem depois: "recebi 50 da Ana e 30 do Caio". */
const VERBO_QUE_PASSA = /^(recebi|ganhei|vendi|investi|apliquei|guardei)\s/i;
const VAZIAS = /^(?:o|a|os|as|de|do|da|no|na|em|com|e|um|uma|r|rs|reais|hoje|hj|ontem|anteontem|dia|mais|tambem)$/;

const simples = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** O pedaço diz o que foi e quanto foi? "3 pizzas" e "jantar dia 3" não dizem. */
function completo(trecho: string): boolean {
  if (lerDivida(trecho)) return /\d/.test(trecho);
  const palavras = simples(trecho).split(/\s+/);
  for (let i = palavras.length - 1; i >= 0; i--) {
    const p = palavras[i].replace(/^r\$/, "");
    if (!/^\d/.test(p) || p.includes("/") || palavras[i - 1] === "dia" || /^\d+x$/.test(p) || /^(x|vezes)$/.test(palavras[i + 1] ?? "")) continue;
    if (!parseValorBR(p)) continue;
    let depois = palavras.slice(i + 1).join(" ");
    const antes = palavras.slice(0, i).filter((x) => /[a-z]{2}/.test(x) && !VAZIAS.test(x) && !VERBO.test(x));
    for (let m = depois.match(SO_ACOMPANHA); m && depois; m = depois.match(SO_ACOMPANHA)) depois = depois.slice(m[0].length).trim();
    return antes.length ? !depois || LUGAR.test(depois) : LUGAR.test(depois);
  }
  return false;
}

/** "50 mercado": o valor antes do nome. "2 pizzas" é quantidade. */
function valorPrimeiro(trecho: string): boolean {
  const m = simples(trecho).match(/^(r\$\s*)?(\d[\d.]*(?:,\d{1,2})?) (?!x\b|vezes\b)[a-z][^\d]*$/);
  return !!m && (!!m[1] || m[2].includes(",") || (parseValorBR(m[2]) ?? 0) >= 500);
}

/** Os pedaços da frase, um por compra. Uma compra só (ou dúvida): lista com um pedaço. */
export function separarCompras(texto: string): string[] {
  const inteira = juntarCentavos(texto.trim());
  const partes = inteira.split(SEPARADOR);
  const pedacos = partes.filter((_, i) => i % 2 === 0 && partes[i].trim());
  if (pedacos.length > 1 && pedacos.length <= MAX && pedacos.every(valorPrimeiro)) return pedacos.map((p) => p.trim());
  const compras: string[] = [];
  let atual = "";
  for (let i = 0; i < partes.length; i += 2) {
    atual += partes[i];
    if (completo(atual)) {
      compras.push(atual.trim());
      atual = "";
    } else atual += partes[i + 1] ?? "";
  }
  // Sobrou um pedaço: com valor ("uber 20 ida e volta"), é outra compra; sem valor, é o resto da última.
  if (atual.trim() && compras.length && /[a-z]{2}.*\s(?:r\$\s*)?\d/i.test(simples(atual)) && lerFrase(atual, "saida", "2026-01-31")) compras.push(atual.trim());
  else if (atual.trim()) return compras.length > 1 ? [...compras.slice(0, -1), `${compras.at(-1)} e ${atual.trim()}`] : [texto];
  if (compras.length < 2 || compras.length > MAX) return [texto];
  const verbo = compras[0].match(VERBO_QUE_PASSA)?.[1];
  if (!verbo) return compras;
  return compras.map((c, i) => (i && (/^(r\$\s*)?\d/i.test(c) || /^vendi$/i.test(verbo)) && !VERBO.test(simples(c).split(" ")[0]) ? `${verbo} ${c}` : c));
}

const TEM_DIA = new RegExp(`(?:^|\\s)${DIA}(?=\\s|$)|\\bde (?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\\b`);

/**
 * Lê cada compra da frase. null: é uma só, e quem lê é `lerFrase`.
 * O dia dito uma vez, no começo ou no fim, vale para todas; a forma de pagamento, só quando fecha a frase.
 */
export function lerVarias(texto: string, tipoEscolhido: TipoMovimento, hoje: string, regras: RegraCategorizacao[] = []): FraseLida[] | null {
  let trechos = separarCompras(texto);
  if (trechos.length < 2 && /\b(?:reais|centavos?)\b/i.test(texto)) trechos = separarCompras(numerosPorExtenso(texto));
  if (trechos.length < 2) return null;
  const lidas = trechos.map((t) => lerFrase(t, tipoEscolhido, hoje, regras));
  if (lidas.some((l) => !l?.descricao || normalizar(l.descricao) === "gasto")) return null;
  const itens = lidas as FraseLida[];
  const comDia = trechos.map((t, i) => (TEM_DIA.test(simples(t)) ? i : -1)).filter((i) => i >= 0);
  const [i] = comDia;
  const paraTodas = comDia.length === 1 && (i === trechos.length - 1 || new RegExp(`^(?:\\S+ )?${DIA}(?: |$)`).test(simples(trechos[0])));
  const comForma = itens.filter((l) => l.formaPagamento);
  const forma = comForma.length === 1 && itens.at(-1)!.formaPagamento;
  return itens.map((l) => ({
    ...l,
    ...(paraTodas && l.data && { data: itens[i].data, vencimento: itens[i].vencimento }),
    ...(forma && { formaPagamento: forma }),
  }));
}
