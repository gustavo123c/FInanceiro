// A busca geral (Ctrl K): o que procurar a partir do que a pessoa digitou. Sem tela e sem banco.
import { parseValorBR } from "./dinheiro";
import { normalizar } from "./texto";

export interface Procura {
  /** Todas precisam aparecer na descrição, em qualquer ordem. Só letras e números: vão para um filtro do banco. */
  palavras: string[];
  /** "35", "35,00" ou "R$ 1.204": também acha pelo valor exato. */
  valorCentavos: number | null;
}

export function lerProcura(q: string): Procura {
  const palavras = normalizar(q)
    .slice(0, 60)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 6);
  return { palavras, valorCentavos: parseValorBR(q) || null };
}

/** Categorias ou pessoas em que cada palavra digitada começa uma palavra do nome: "transp" acha Transporte. */
export function nomesQueCasam<T extends { nome: string }>(lista: readonly T[], palavras: readonly string[]): T[] {
  if (!palavras.length || palavras.every((p) => p.length < 3)) return [];
  return lista.filter((x) => {
    const partes = normalizar(x.nome).split(/[^a-z0-9]+/);
    return palavras.every((p) => partes.some((parte) => parte.startsWith(p)));
  });
}
