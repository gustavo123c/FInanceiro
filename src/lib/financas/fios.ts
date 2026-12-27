// As parcelas do cartão como fios: cada compra segue pelos meses e acaba quando termina de pagar.
import type { Cartao, CompraNoCartao } from "./cartao";
import { deslocarMes } from "./periodo";

export interface Fio {
  /** Compra (nome e número de parcelas), "avista" ou "outras" */
  chave: string;
  nome: string;
  /** Centavos em cada mês mostrado */
  valores: number[];
  /** Contorno no desenho */
  desenho: string;
  /** Primeiro e último mês com valor */
  de: number;
  ate: number;
}

export interface FiosDoCartao {
  /** `fecha` diz a fatura de cada coluna */
  meses: { fecha: string; total: number }[];
  fios: Fio[];
  /** O que cai depois do último mês mostrado */
  depois: number;
  largura: number;
}

export const ALTURA_DOS_FIOS = 150;
const COLUNA = 100;
const MESES = 6;
const PARCELADAS = 4;
const VAO = 3;
const MINIMO = 5;
/** Largura da ponta arredondada: entre uma coluna e outra cabem duas. */
const PONTA = 14;

const nomeDaCompra = (c: CompraNoCartao) => (c.parcela ? c.descricao.replace(/\s*\(\d{1,2}\/\d{1,2}\)\s*$/, "") : c.descricao);

export function fiosDoCartao(c: Cartao): FiosDoCartao | null {
  if (!c.proximas.length) return null;
  const mesDe = (fecha: string) => fecha.slice(0, 7);
  const primeiro = mesDe(c.aberta.fecha);
  const ultimo = mesDe(c.proximas.at(-1)!.fecha);
  const chaves: string[] = [];
  for (let m = primeiro; m <= ultimo && chaves.length < MESES; m = deslocarMes(m, 1)) chaves.push(m);
  const faturas = [c.aberta, ...c.proximas];
  const colunas = chaves.map((m) => faturas.find((f) => mesDe(f.fecha) === m));
  const meses = colunas.map((f, i) => ({ fecha: f?.fecha ?? `${chaves[i]}-01`, total: f?.total ?? 0 }));

  const porCompra = new Map<string, { nome: string; valores: number[] }>();
  colunas.forEach((f, i) =>
    f?.compras.forEach((x) => {
      if (x.valorCentavos <= 0) return; // estorno abate o total, mas não tem grossura
      const nome = nomeDaCompra(x);
      const chave = `${nome}|${x.parcela?.de ?? 1}`;
      const fio = porCompra.get(chave) ?? { nome, valores: chaves.map(() => 0) };
      fio.valores[i] += x.valorCentavos;
      porCompra.set(chave, fio);
    }),
  );
  const soma = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const todos = [...porCompra].map(([chave, f]) => ({ chave, ...f }));
  const segue = (f: { valores: number[] }) => f.valores.slice(1).some((v) => v > 0);
  const juntar = (chave: string, nome: string, l: typeof todos) =>
    l.length ? [{ chave, nome, valores: chaves.map((_, i) => soma(l.map((f) => f.valores[i]))) }] : [];
  const seguem = todos.filter(segue).sort((a, b) => soma(b.valores.slice(1)) - soma(a.valores.slice(1)));
  const separadas = seguem.length > PARCELADAS + 1 ? seguem.slice(0, PARCELADAS) : seguem;
  const escolhidos = [
    ...separadas,
    ...juntar("outras", "Outras parcelas", seguem.slice(separadas.length)),
    ...juntar(
      "avista",
      "Só nesta fatura",
      todos.filter((f) => !segue(f)),
    ),
  ].map((f) => ({ ...f, de: f.valores.findIndex((v) => v > 0), ate: f.valores.findLastIndex((v) => v > 0) }));
  // Quem acaba depois fica por cima e desce conforme os outros terminam.
  escolhidos.sort((a, b) => b.ate - a.ate || soma(b.valores) - soma(a.valores));

  const maior = Math.max(1, ...chaves.map((_, i) => soma(escolhidos.map((f) => f.valores[i]))));
  const util = ALTURA_DOS_FIOS - (escolhidos.length - 1) * VAO;
  const base = chaves.map(() => ALTURA_DOS_FIOS);
  const fios: Fio[] = [];
  for (const f of [...escolhidos].reverse()) {
    const trechos = f.valores.slice(f.de, f.ate + 1).map((v, j) => {
      const i = f.de + j;
      const h = v > 0 ? Math.max(MINIMO, (v / maior) * util) : 0;
      const baixo = base[i];
      base[i] -= h + (h ? VAO : 0);
      return { x: i * COLUNA + COLUNA / 2, cima: baixo - h, baixo };
    });
    fios.unshift({ ...f, desenho: contorno(trechos) });
  }
  return { meses, fios, depois: soma(c.proximas.filter((f) => mesDe(f.fecha) > chaves.at(-1)!).map((f) => f.total)), largura: chaves.length * COLUNA };
}

/** Reto em cada mês e curvo entre eles, com as duas pontas arredondadas. */
function contorno(t: { x: number; cima: number; baixo: number }[]): string {
  const m = COLUNA / 4;
  const n = (v: number) => Math.round(v * 10) / 10;
  let d = `M${t[0].x - m},${n(t[0].cima)}`;
  t.forEach((p, i) => {
    const q = t[i + 1];
    d += `H${p.x + m}`;
    if (q) d += `C${(p.x + q.x) / 2},${n(p.cima)} ${(p.x + q.x) / 2},${n(q.cima)} ${q.x - m},${n(q.cima)}`;
  });
  const u = t.at(-1)!;
  d += `a${PONTA},${n((u.baixo - u.cima) / 2)} 0 0 1 0,${n(u.baixo - u.cima)}`;
  for (let i = t.length - 1; i >= 0; i--) {
    const p = t[i];
    const q = t[i - 1];
    d += `H${p.x - m}`;
    if (q) d += `C${(p.x + q.x) / 2},${n(p.baixo)} ${(p.x + q.x) / 2},${n(q.baixo)} ${q.x + m},${n(q.baixo)}`;
  }
  return `${d}a${PONTA},${n((t[0].baixo - t[0].cima) / 2)} 0 0 1 0,${n(t[0].cima - t[0].baixo)}Z`;
}
