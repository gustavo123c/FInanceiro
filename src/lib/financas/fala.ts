// Frases faladas ("gastei trinta e dois reais no mercado", "o Caio me deve cinquenta") → texto que o
// interpretador de lançamentos entende.
import type { RegraCategorizacao } from "./categorias";
import { interpretarTexto, type LancamentoInterpretado } from "./texto-livre";

const UNIDADES: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Converte números por extenso em algarismos: "mil e duzentos" → "1200", "trinta e dois e cinquenta" → "32,50". */
export function numerosPorExtenso(texto: string): string {
  const palavras = texto.split(/\s+/);
  const out: string[] = [];
  let i = 0;
  while (i < palavras.length) {
    const ler = (j: number) => {
      let total = 0;
      let parcial = 0;
      let ultimo = Infinity; // último pedaço somado: "trinta e dois" sim, "dois e cinquenta" não
      let k = j;
      let achou = false;
      while (k < palavras.length) {
        const p = sem(palavras[k]).replace(/[.,!?]+$/, "");
        if (p in UNIDADES && UNIDADES[p] < ultimo) {
          parcial += UNIDADES[p];
          ultimo = UNIDADES[p] === 0 ? 0 : UNIDADES[p] >= 100 ? 100 : UNIDADES[p] >= 20 ? 10 : 1;
          if (UNIDADES[p] >= 10 && UNIDADES[p] < 20) ultimo = 1;
          achou = true;
        } else if (p === "mil" && total === 0) {
          total = (parcial || 1) * 1000;
          parcial = 0;
          ultimo = 1000;
          achou = true;
        } else if (p === "e" && achou) {
          const prox = sem(palavras[k + 1] ?? "").replace(/[.,!?]+$/, "");
          if (!(prox in UNIDADES) || UNIDADES[prox] >= ultimo) break;
        } else break;
        k++;
      }
      return { valor: total + parcial, fim: k, achou };
    };
    const r = ler(i);
    // "um lanche", "uma pizza": artigo, não número (a não ser "um real")
    const artigo = r.fim === i + 1 && /^uma?$/.test(sem(palavras[i])) && !/^(reais|real)$/.test(sem(palavras[i + 1] ?? ""));
    if (!r.achou || artigo) {
      out.push(palavras[i]);
      i++;
      continue;
    }
    let numero = String(r.valor);
    let k = r.fim;
    // "trinta reais e cinquenta (centavos)" / "trinta e dois e cinquenta"
    const moeda = /^(reais|real|conto|contos|pila)$/.test(sem(palavras[k] ?? ""));
    if (moeda) k++;
    if (sem(palavras[k] ?? "") === "e") {
      const c = ler(k + 1);
      if (c.achou && c.valor < 100) {
        numero += `,${String(c.valor).padStart(2, "0")}`;
        k = c.fim;
        if (/^centavos?$/.test(sem(palavras[k] ?? ""))) k++;
      }
    }
    out.push(numero);
    if (moeda) out.push("reais");
    i = k;
  }
  return out.join(" ");
}

export interface FalaInterpretada extends LancamentoInterpretado {
  /** "me deve" / "devo": sem data, vai para "Na espera". */
  espera: boolean;
}

export function interpretarFala(fala: string, hoje: string, regras: RegraCategorizacao[] = []): FalaInterpretada | null {
  let t = numerosPorExtenso(fala.trim()).replace(/[.!?]+$/, "");
  let espera = false;
  let tipoForcado: "entrada" | "saida" | null = null;
  let pessoa: string | null = null;
  // "o Caio me deve 50", "Caio tá me devendo 50"
  const deve = t.match(/^(?:o |a )?(.+?)\s+(?:me deve|(?:esta|está|ta|tá) me devendo|ficou me devendo)\s+(.+)$/i);
  // "devo 50 pro Caio", "eu devo 50 para o Caio"
  const devo = t.match(/^(?:eu )?(?:devo|to devendo|tô devendo|estou devendo|fiquei devendo)\s+(.+?)\s+(?:pro|pra|para o|para a|para|ao|à|a)\s+(.+)$/i);
  if (deve) {
    espera = true;
    tipoForcado = "entrada";
    pessoa = deve[1].trim();
    t = `${deve[2]} ${pessoa}`;
  } else if (devo) {
    espera = true;
    tipoForcado = "saida";
    pessoa = devo[2].trim();
    t = `${devo[1]} ${pessoa}`;
  }
  const r = interpretarTexto(t, hoje, regras);
  if (!r) return null;
  if (tipoForcado) {
    const nome = pessoa!.charAt(0).toUpperCase() + pessoa!.slice(1);
    return { ...r, tipo: tipoForcado, pessoa: nome, descricao: r.descricao || nome, espera };
  }
  return { ...r, espera };
}
