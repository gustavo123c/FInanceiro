// Atalhos do "Novo lançamento": o que você mais repete, com a categoria de sempre e, quando não muda, o valor.
import { normalizar } from "./texto";

export interface LinhaRecente {
  descricao: string | null;
  tipo: string;
  valor_centavos: number | string;
  categoria_id: string | null;
}

export interface Atalho {
  descricao: string;
  tipo: "saida" | "entrada" | "investimento";
  /** null = o valor muda de uma vez para outra: quem lança digita. */
  valorCentavos: number | null;
  categoriaId: string | null;
}

/** Parte das vezes em que o mesmo valor precisa aparecer para valer como "o de sempre". */
const VALOR_FIXO = 0.6;

const TIPOS = new Set(["saida", "entrada", "investimento"]);

function maisComum<T>(v: T[]): T {
  const n = new Map<T, number>();
  v.forEach((x) => n.set(x, (n.get(x) ?? 0) + 1));
  // Em empate fica o primeiro (as linhas vêm do mais recente para o mais antigo).
  return [...n.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

function valorDeSempre(valores: number[]): number | null {
  const v = maisComum(valores);
  return valores.filter((x) => x === v).length / valores.length >= VALOR_FIXO ? v : null;
}

/**
 * Agrupa pela descrição (sem acento nem maiúsculas) e pelo tipo; só entra o que aparece 2+ vezes.
 * `linhas` em ordem do mais recente para o mais antigo.
 */
export function atalhosFrequentes(linhas: LinhaRecente[], max = 8): Atalho[] {
  const grupos = new Map<string, { ordem: number; linhas: LinhaRecente[] }>();
  linhas.forEach((l, i) => {
    const d = l.descricao?.trim();
    if (!d || !TIPOS.has(l.tipo)) return;
    const chave = `${l.tipo}|${normalizar(d)}`;
    const g = grupos.get(chave) ?? { ordem: i, linhas: [] };
    g.linhas.push(l);
    grupos.set(chave, g);
  });
  return [...grupos.values()]
    .filter((g) => g.linhas.length >= 2)
    .sort((a, b) => b.linhas.length - a.linhas.length || a.ordem - b.ordem)
    .slice(0, max)
    .map((g) => {
      const cats = g.linhas.map((l) => l.categoria_id).filter((c): c is string => !!c);
      return {
        descricao: g.linhas[0].descricao!.trim(),
        tipo: g.linhas[0].tipo as Atalho["tipo"],
        valorCentavos: valorDeSempre(g.linhas.map((l) => Number(l.valor_centavos))),
        categoriaId: cats.length ? maisComum(cats) : null,
      };
    });
}
