export type ChaveDoMes = "saldo" | "entradas" | "saidas" | "investido";
export type TotaisDoMes = Record<ChaveDoMes, number>;

export interface Braco {
  /** saidas, investido, saldo ou o nome da categoria, com "cat:" na frente */
  chave: string;
  valor: number;
  /** Grossura do braço */
  altura: number;
  /** Onde ele sai do leito, à esquerda, e onde chega, à direita */
  sai: number;
  chega: number;
  /** Altura do meio da chegada: é onde fica o nome */
  meio: number;
}

export interface RioDoMes {
  bracos: Braco[];
  /** Quanto do leito veio do que entrou e quanto faltou, de cima para baixo */
  entrou: number;
  faltou: number;
  /** Centavos gastos e investidos além do que entrou */
  falta: number;
  altura: number;
}

/** Altura do leito inteiro, em pixels */
const LEITO = 150;
const MINIMO = 8;
/** Cada chegada tem um nome que se toca com o dedo: elas não podem ficar mais perto que isto. */
const LUGAR = 48;
const VAO = 10;

export const OUTROS_GASTOS = "Outros gastos";

/** Até quatro braços: todas as categorias, se couberem, ou as três maiores e o resto. */
function porCategoria(saidas: number, maiores: { categoria: string; total: number }[]): [string, number][] {
  const soma = (n: number) => maiores.slice(0, n).reduce((t, c) => t + c.total, 0);
  // Com estorno em alguma categoria, as partes passam do todo e não dá para desenhar.
  if (maiores.length < 2 || soma(4) > saidas) return [["saidas", saidas]];
  const quantas = soma(4) === saidas ? 4 : 3;
  const partes = maiores.slice(0, quantas).map((c): [string, number] => [`cat:${c.categoria}`, c.total]);
  return [...partes, [`cat:${OUTROS_GASTOS}`, saidas - soma(quantas)]];
}

/**
 * O mês como um rio: o que entrou corre da esquerda e se divide em gastos, investido e o que sobrou.
 * Quando saiu mais do que entrou, o leito é tudo o que saiu, e a parte de baixo dele é o que faltou.
 * Se tudo foi para gastos, um braço só seria um bloco: ele se abre nas maiores categorias.
 * Estorno maior que o gasto conta como gasto zero.
 */
export function rioDoMes({ entradas, saidas, investido }: TotaisDoMes, maiores: { categoria: string; total: number }[] = []): RioDoMes {
  const e = Math.max(0, entradas);
  const s = Math.max(0, saidas);
  const i = Math.max(0, investido);
  const total = Math.max(e, s + i);
  const falta = Math.max(0, s + i - e);
  let sai = 0;
  let lugar = 0;
  const bracos: Braco[] = [];
  const sobra = Math.max(0, e - s - i);
  const gastos: [string, number][] = i || sobra ? [["saidas", s]] : porCategoria(s, maiores);
  for (const [chave, valor] of [...gastos, ["investido", i], ["saldo", sobra]] as [string, number][]) {
    if (!valor) continue;
    const altura = Math.max(MINIMO, (valor / total) * LEITO);
    const ocupa = Math.max(altura, LUGAR);
    const meio = lugar + ocupa / 2;
    bracos.push({ chave, valor, altura, sai, chega: meio - altura / 2, meio });
    sai += altura;
    lugar += ocupa + VAO;
  }
  // Uma falta de poucos reais ainda aparece.
  const faltou = falta ? (e ? Math.min(sai - MINIMO, Math.max(MINIMO, (falta / total) * sai)) : sai) : 0;
  return { bracos, entrou: sai - faltou, faltou, falta, altura: Math.max(0, lugar - VAO) };
}
