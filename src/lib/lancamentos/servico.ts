// Lançamentos com o banco, em nome de quem está logado (o RLS vale em tudo daqui).
import "server-only";
import type { Cliente } from "@/lib/acoes-comum";
import { capitalizar, normalizar } from "@/lib/financas/texto";
import { ErroVisivel, registrarErro } from "@/lib/seguranca";
import type { TipoPessoa } from "@/lib/tipos-app";
import { type DadosLancamento, linhaDoLancamento, temCategoria, tipoDaPessoa } from "./regras";

export async function resolverPessoa(supabase: Cliente, nome: string | null, tipo: TipoPessoa = "outro"): Promise<string | null> {
  const norm = normalizar(nome ?? "");
  if (!nome || !norm) return null;
  const procurar = async () => (await supabase.from("pessoas").select("id").eq("nome_normalizado", norm).maybeSingle<{ id: string }>()).data?.id ?? null;
  const existe = await procurar();
  if (existe) return existe;
  const { data, error } = await supabase
    .from("pessoas")
    .insert({ nome: capitalizar(nome), nome_normalizado: norm, tipo })
    .select("id")
    .single<{ id: string }>();
  if (data) return data.id;
  // Dois "Salvar" ao mesmo tempo com o mesmo nome novo: vale a que entrou primeiro.
  const outra = error?.code === "23505" ? await procurar() : null;
  if (!outra) throw new ErroVisivel("Não foi possível salvar a pessoa.");
  return outra;
}

/** A conta usada quando ninguém escolhe: a mais antiga em uso. */
export async function contaPadrao(supabase: Cliente): Promise<string | null> {
  const { data } = await supabase.from("contas").select("id").eq("arquivada", false).order("criado_em").limit(1).maybeSingle<{ id: string }>();
  return data?.id ?? null;
}

export async function nomeDaCategoria(supabase: Cliente, id: string | null): Promise<string | null> {
  if (!id) return null;
  const { data } = await supabase.from("categorias").select("nome").eq("id", id).maybeSingle<{ nome: string }>();
  return data?.nome ?? null;
}

export async function montarLinha(supabase: Cliente, t: DadosLancamento) {
  const [categoria, contaId, pessoaId] = await Promise.all([
    temCategoria(t.tipo) ? nomeDaCategoria(supabase, t.categoriaId) : null,
    t.contaId ?? contaPadrao(supabase),
    t.tipo === "transferencia" ? null : resolverPessoa(supabase, t.pessoa, tipoDaPessoa(t)),
  ]);
  return linhaDoLancamento(t, { contaId, pessoaId, categoria });
}

/** Aprende: da próxima vez, a mesma descrição já vem com esta categoria. Devolve false se não deu. */
export async function aprenderCategorias(
  supabase: Cliente,
  usuarioId: string,
  regras: Iterable<readonly [padrao: string, categoriaId: string]>,
): Promise<boolean> {
  const linhas = [...regras].filter(([padrao]) => padrao);
  if (!linhas.length) return true;
  const atualizado_em = new Date().toISOString();
  const { error } = await supabase.from("regras_categorizacao").upsert(
    linhas.map(([padrao, categoria_id]) => ({ usuario_id: usuarioId, padrao, categoria_id, atualizado_em })),
    { onConflict: "empresa_id,padrao" },
  );
  if (error) registrarErro("regra de categoria", error);
  return !error;
}
