// Metas do mês: limite por categoria, quanto guardar e quanto investir.
import type { Resumo } from "./calculos";

export interface MetaDoMes {
  id: string;
  nome: string;
  tipo: "limite_categoria" | "guardar" | "investir";
  valorCentavos: number;
  atual: number;
  cor: string | null;
}

export interface LinhaMeta {
  id: string;
  nome: string | null;
  tipo: string;
  categoria_id: string | null;
  valor_centavos: number;
}

/** Cada meta com o quanto já foi: gasto na categoria, investido ou sobrado no mês. */
export function metasDoMes(linhas: LinhaMeta[], categorias: { id: string; nome: string; cor: string }[], r: Resumo): MetaDoMes[] {
  return linhas.map((m) => {
    const cat = categorias.find((c) => c.id === m.categoria_id);
    const tipo = m.tipo as MetaDoMes["tipo"];
    return {
      id: m.id,
      nome: m.nome ?? (tipo === "limite_categoria" ? (cat?.nome ?? "Categoria") : tipo === "guardar" ? "Guardar no mês" : "Investir no mês"),
      tipo,
      valorCentavos: Number(m.valor_centavos),
      atual: tipo === "limite_categoria" ? (r.porCategoria.find((c) => c.categoria === cat?.nome)?.total ?? 0) : tipo === "investir" ? r.investido : r.saldo,
      cor: cat?.cor ?? null,
    };
  });
}
