import "server-only";
import { registrarErro } from "@/lib/seguranca";
import { NENHUM, recorteAtivo, type Recorte } from "@/lib/financas/recorte";
import type { TipoMovimento } from "@/lib/financas/tipos";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import type { Categoria, Membro, Papel } from "@/lib/tipos-app";
import { type Cliente, semErro } from "./sessao";

export async function listarRegras(supabase: Cliente): Promise<RegraCategorizacao[]> {
  const { data } = semErro(
    await supabase
      .from("regras_categorizacao")
      .select("padrao, categoria:categorias(nome)")
      .returns<{ padrao: string; categoria: { nome: string } | null }[]>(),
    "regras",
  );
  return (data ?? []).filter((r) => r.categoria).map((r) => ({ padrao: r.padrao, categoria: r.categoria!.nome }));
}

export async function listarCategorias(supabase: Cliente, incluirArquivadas = false): Promise<Categoria[]> {
  let q = supabase.from("categorias").select("id, nome, cor, icone, arquivada").order("ordem").order("nome");
  if (!incluirArquivadas) q = q.eq("arquivada", false);
  const { data } = semErro(await q, "categorias");
  return (data ?? []).map((c) => ({ ...c, usos: 0 }));
}

/** Nome do que está filtrado em Início e Relatórios ("Obra Vila Nova · Marketing"); null sem filtro. */
export async function rotuloDoRecorte(supabase: Cliente, r: Recorte): Promise<string | null> {
  if (!recorteAtivo(r)) return null;
  const nome = async (tabela: "empreendimentos" | "centros_custo" | "contas", id: string | null, vazio: string) => {
    if (!id) return null;
    if (id === NENHUM) return vazio;
    const { data, error } = await supabase.from(tabela).select("nome").eq("id", id).maybeSingle<{ nome: string }>();
    if (error) registrarErro("nome do filtro", error);
    return data?.nome ?? "filtro desconhecido";
  };
  const nomes = await Promise.all([
    nome("empreendimentos", r.empreendimento, "Sem empreendimento"),
    nome("centros_custo", r.centro, "Sem centro de custo"),
    nome("contas", r.conta, "Sem conta"),
  ]);
  return nomes.filter(Boolean).join(" · ");
}

export interface RecorrenciaVista {
  id: string;
  descricao: string;
  tipo: TipoMovimento;
  valorCentavos: number;
  frequencia: "semanal" | "mensal" | "anual";
  proximaData: string;
  /** Dia do mês cadastrado: 31 continua 31 depois de passar por fevereiro. */
  dia: number | null;
  ativa: boolean;
  categoriaId: string | null;
}

export async function listarRecorrencias(supabase: Cliente): Promise<RecorrenciaVista[]> {
  const { data } = semErro(
    await supabase.from("recorrencias").select("id, descricao, tipo, valor_centavos, frequencia, proxima_data, dia, ativa, categoria_id").order("proxima_data"),
    "recorrências",
  );
  return (data ?? []).map((r) => ({
    id: r.id,
    descricao: r.descricao,
    tipo: r.tipo,
    valorCentavos: Number(r.valor_centavos),
    frequencia: r.frequencia,
    proximaData: r.proxima_data,
    dia: r.dia,
    ativa: r.ativa,
    categoriaId: r.categoria_id,
  }));
}

/** Você primeiro, depois por nome. */
export function ordenarEquipe(membros: { id: string; nome: string | null; papel: Papel; cargo: string | null }[], eu: string): Membro[] {
  return membros
    .map((m) => ({ ...m, nome: m.nome || "Sem nome", eu: m.id === eu }))
    .sort((a, b) => Number(b.eu) - Number(a.eu) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Membros da empresa com nome (ordem: você primeiro, depois por nome). */
export async function listarEquipe(supabase: Cliente, empresaId: string, eu: string): Promise<Membro[]> {
  const { data } = semErro(
    await supabase
      .from("membros")
      .select("usuario_id, papel, cargo, usuario:usuarios(nome)")
      .eq("empresa_id", empresaId)
      .returns<{ usuario_id: string; papel: Papel; cargo: string | null; usuario: { nome: string | null } | null }[]>(),
    "equipe",
  );
  return ordenarEquipe(
    (data ?? []).map((m) => ({ id: m.usuario_id, nome: m.usuario?.nome ?? null, papel: m.papel, cargo: m.cargo })),
    eu,
  );
}
