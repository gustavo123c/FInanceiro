// Cofrinhos: ler o objetivo escrito numa frase, saber quanto guardar por mês e se está no ritmo.
import { parseValorBR } from "./dinheiro";
import { fimDoMes } from "./datas";
import { deslocarMes, diasNoMes } from "./periodo";
import { juntarCentavos } from "./texto-livre";
import { capitalizar, normalizar } from "./texto";

export interface ObjetivoLido {
  nome: string;
  valorCentavos: number | null;
  prazo: string | null;
}

const MES = "janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const NOMES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SOBRAS = new Set(
  "quero queria preciso vou juntar guardar economizar poupar ter fazer comprar um uma o a os as de do da para pra pro por ate em no na reais real r$ e meu minha com total".split(
    " ",
  ),
);
const doisDigitos = (n: number | string) => String(n).padStart(2, "0");

function lerPrazo(texto: string, hoje: string): { prazo: string | null; resto: string } {
  const ano = Number(hoje.slice(0, 4));
  const regras: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [
      /(?:(?:at[eé]|em|para|pra|no)\s+)?(?:o\s+)?(?:dia\s+)?(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?!\d)/i,
      (m) => {
        const [d, mes] = [Number(m[1]), Number(m[2])];
        if (mes < 1 || mes > 12 || d < 1) return null;
        const monta = (a: number) => (d <= diasNoMes(`${a}-${doisDigitos(mes)}`) ? `${a}-${doisDigitos(mes)}-${doisDigitos(d)}` : null);
        if (m[3]) return monta(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]));
        const deste = monta(ano);
        return deste && deste > hoje ? deste : monta(ano + 1);
      },
    ],
    [/(?:at[eé]|para|pra|no)\s+(?:o\s+)?(?:fim|final)\s+d[eo]\s+ano/i, () => `${ano}-12-31`],
    [/(?:em|daqui\s+a)\s+(\d{1,2})\s+m[eê]s(?:es)?/i, (m) => (Number(m[1]) ? fimDoMes(`${deslocarMes(hoje.slice(0, 7), Number(m[1]))}-01`) : null)],
    [/(?:em|daqui\s+a)\s+(?:(\d{1,2})|um|dois)\s+anos?/i, (m) => `${ano + (m[1] ? Number(m[1]) : /dois/i.test(m[0]) ? 2 : 1)}${hoje.slice(4, 7)}-01`],
    [
      new RegExp(`(?:at[eé]|em|para|pra)\\s+(?:o\\s+fim\\s+de\\s+)?(${MES})(?:\\s+(?:de\\s+)?(\\d{4}))?(?=\\s|[.,!]|$)`, "i"),
      (m) => {
        const mes = NOMES.indexOf(normalizar(m[1])) + 1;
        const a = m[2] ? Number(m[2]) : mes >= Number(hoje.slice(5, 7)) ? ano : ano + 1;
        return fimDoMes(`${a}-${doisDigitos(mes)}-01`);
      },
    ],
  ];
  for (const [regra, monta] of regras) {
    const m = texto.match(regra);
    const prazo = m && monta(m);
    // Prazo que já passou não ajuda: a pessoa escolhe outro.
    if (m && prazo) return { prazo: prazo > hoje ? prazo : null, resto: texto.replace(m[0], " ") };
  }
  return { prazo: null, resto: texto };
}

/** "viagem, R$ 2.000 até julho" → nome, valor e prazo. O que faltar volta vazio, para a pessoa completar. */
export function lerObjetivo(texto: string, hoje: string): ObjetivoLido {
  const { prazo, resto } = lerPrazo(texto, hoje);
  let valorCentavos: number | null = null;
  const nome: string[] = [];
  for (const parte of juntarCentavos(resto.replace(/r\$\s*/gi, "")).split(/\s+/)) {
    const limpa = parte.replace(/^[,.;:!]+|[,.;:!]+$/g, "");
    if (!limpa) continue;
    const v = /^\d/.test(limpa) ? parseValorBR(limpa) : null;
    if (v) valorCentavos = Math.max(valorCentavos ?? 0, v);
    else nome.push(limpa);
  }
  while (nome.length && SOBRAS.has(normalizar(nome[0]))) nome.shift();
  while (nome.length && SOBRAS.has(normalizar(nome.at(-1)!))) nome.pop();
  return { nome: capitalizar(nome.join(" ")).slice(0, 60), valorCentavos, prazo };
}

export interface Cofrinho {
  id: string;
  nome: string;
  objetivoCentavos: number;
  inicialCentavos: number;
  prazo: string | null;
  criadoEm: string; // aaaa-mm-dd
}

export interface MovimentoDoCofrinho {
  cofrinhoId: string;
  tipo: string;
  valorCentavos: number;
}

/** O que foi posto menos o que foi tirado, a partir do que já existia. */
export function guardadoEm(c: Pick<Cofrinho, "id" | "inicialCentavos">, movs: MovimentoDoCofrinho[]): number {
  return movs.reduce(
    (s, m) => (m.cofrinhoId !== c.id ? s : m.tipo === "investimento" ? s + m.valorCentavos : m.tipo === "entrada" ? s - m.valorCentavos : s),
    c.inicialCentavos,
  );
}

export type RitmoDoCofrinho = "completo" | "no-ritmo" | "atrasado" | "sem-prazo" | "prazo-passou";

export interface SituacaoDoCofrinho {
  guardado: number;
  falta: number;
  fracao: number;
  /** Quanto guardar por mês para chegar no prazo. */
  porMes: number | null;
  meses: number;
  ritmo: RitmoDoCofrinho;
  /** Quanto deveria ter hoje a mais para estar no ritmo. */
  atraso: number;
}

const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);

export function situacaoDoCofrinho(c: Cofrinho, guardado: number, hoje: string): SituacaoDoCofrinho {
  const falta = Math.max(0, c.objetivoCentavos - guardado);
  const base = { guardado, falta, fracao: Math.min(1, Math.max(0, guardado / c.objetivoCentavos)), porMes: null, meses: 0, atraso: 0 };
  if (!falta) return { ...base, ritmo: "completo" };
  if (!c.prazo) return { ...base, ritmo: "sem-prazo" };
  if (c.prazo < hoje) return { ...base, ritmo: "prazo-passou" };
  const meses = Math.max(1, Math.round(dias(hoje, c.prazo) / 30.44));
  // O esperado cresce por igual, do dia em que foi criado até o prazo. No primeiro mês ainda não há o que cobrar.
  const total = Math.max(1, dias(c.criadoEm, c.prazo));
  const passados = Math.max(0, dias(c.criadoEm, hoje));
  const esperado = c.inicialCentavos + Math.round((Math.max(0, c.objetivoCentavos - c.inicialCentavos) * passados) / total);
  const atraso = passados < 30 ? 0 : Math.max(0, esperado - guardado);
  return { ...base, meses, porMes: Math.ceil(falta / meses), atraso, ritmo: atraso > 0 ? "atrasado" : "no-ritmo" };
}

/** O cofrinho citado no texto: "guardei 50 pra viagem" acha "Viagem". Dois que servem: não escolhe por conta própria. */
export function cofrinhoNoTexto<T extends { nome: string }>(texto: string, cofrinhos: readonly T[]): T | null {
  const partes = (s: string) =>
    normalizar(s)
      .split(/[^a-z0-9]+/)
      .filter((p) => p && !SOBRAS.has(p));
  const palavras = new Set(partes(texto));
  const servem = cofrinhos.filter((c) => {
    const nome = partes(c.nome);
    return nome.length > 0 && nome.every((p) => palavras.has(p));
  });
  return servem.length === 1 ? servem[0] : null;
}
