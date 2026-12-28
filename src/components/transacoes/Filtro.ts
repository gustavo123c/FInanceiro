import type { Grupo } from "@/lib/financas/lista";

/** Um filtro da lista, na janela de filtros. */
export interface GrupoDeFiltro {
  id: Grupo;
  rotulo: string;
  opcoes: { valor: string; rotulo: string; cor?: string }[];
  marcados: ReadonlySet<string>;
  onMudar: (m: ReadonlySet<string>) => void;
}

export const reais = (c: number | null) => (c === null ? "" : String(c / 100).replace(".", ","));
export const lerReais = (s: string) => {
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return s.trim() && Number.isFinite(n) ? Math.round(n * 100) : null;
};

export const textoDoValor = (min: number | null, max: number | null) =>
  min !== null && max !== null ? `R$ ${reais(min)} a ${reais(max)}` : min !== null ? `Acima de R$ ${reais(min)}` : `Até R$ ${reais(max)}`;
