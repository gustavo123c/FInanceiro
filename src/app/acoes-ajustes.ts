"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErroVisivel, mensagemSegura } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import { capitalizar, normalizar } from "@/lib/financas/texto";
import { transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";

const uuid = z.uuid();
const nome = z.string().trim().min(1, "Digite um nome").max(60);
const cor = z.string().regex(/^#[0-9a-f]{6}$/i);
const dia = z.number().int().min(1).max(31).nullable();
/** O mesmo teto dos lançamentos; o banco repete. */
const valor = z.number().int().positive("Digite o valor").max(100_000_000_00, "Valor alto demais");
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type R = { ok: true } | { ok: false; erro: string };

async function comUsuario<T>(f: (u: NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>) => Promise<T>): Promise<T | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    const r = await f(u);
    revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos" };
    return { ok: false, erro: mensagemSegura(e, "Algo deu errado. Tente de novo.") };
  }
}

function falhou(error: { code?: string } | null, duplicado = "Já existe um item com esse nome.") {
  if (!error) return;
  throw new ErroVisivel(error.code === "23505" ? duplicado : "Não foi possível salvar.");
}

/** Para mudar um registro (com .select("id")): se nenhum mudou, ele sumiu ou o acesso é só de consulta. */
function mudou(r: { data: unknown[] | null; error: { code?: string } | null }, duplicado?: string) {
  falhou(r.error, duplicado);
  if (!r.data?.length) throw new ErroVisivel("Nada mudou. Atualize a página; se continuar, seu acesso pode ser só de consulta.");
}

// ---------------------------------------------------------------- conta e cartão
export async function salvarNome(valor: string): Promise<R> {
  return comUsuario(async (u) => {
    const { error } = await u.supabase
      .from("usuarios")
      .update({ nome: z.string().trim().max(60).parse(valor) || null })
      .eq("id", u.id);
    falhou(error);
    return { ok: true } as const;
  });
}

export async function salvarCartao(e: { modo: "por_compra" | "so_fatura"; fechamento: number | null; vencimento: number | null }): Promise<R> {
  return comUsuario(async (u) => {
    const { error } = await u.supabase
      .from("usuarios")
      .update({
        modo_cartao: z.enum(["por_compra", "so_fatura"]).parse(e.modo),
        cartao_dia_fechamento: dia.parse(e.fechamento),
        cartao_dia_vencimento: dia.parse(e.vencimento),
      })
      .eq("id", u.id);
    falhou(error);
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------- categorias
export async function salvarCategoria(e: { id?: string; nome: string; cor: string; icone: string }): Promise<R> {
  return comUsuario(async (u) => {
    const n = capitalizar(nome.parse(e.nome));
    const dados = { nome: n, nome_normalizado: normalizar(n), cor: cor.parse(e.cor), icone: z.string().max(40).parse(e.icone) };
    const r = e.id
      ? await u.supabase.from("categorias").update(dados).eq("id", uuid.parse(e.id)).select("id")
      : await u.supabase
          .from("categorias")
          .insert({ ...dados, ordem: 50 })
          .select("id");
    mudou(r, "Já existe uma categoria com esse nome.");
    return { ok: true } as const;
  });
}

export async function arquivarCategoria(id: string, arquivada: boolean): Promise<R> {
  return comUsuario(async (u) => {
    mudou(await u.supabase.from("categorias").update({ arquivada }).eq("id", uuid.parse(id)).select("id"));
    return { ok: true } as const;
  });
}

/** Move tudo de uma categoria para outra e apaga a de origem. */
export async function juntarCategorias(origemId: string, destinoId: string): Promise<R & { movidas?: number }> {
  return comUsuario(async (u) => {
    const [o, d] = [uuid.parse(origemId), uuid.parse(destinoId)];
    if (o === d) throw new ErroVisivel("Escolha uma categoria diferente.");
    // Se algo não mudou de lugar, para aqui: apagar a origem levaria junto regras e metas.
    const { data, error } = await u.supabase.from("transacoes").update({ categoria_id: d }).eq("categoria_id", o).select("id");
    falhou(error);
    falhou((await u.supabase.from("recorrencias").update({ categoria_id: d }).eq("categoria_id", o)).error);
    falhou((await u.supabase.from("regras_categorizacao").update({ categoria_id: d }).eq("categoria_id", o)).error);
    falhou((await u.supabase.from("metas").update({ categoria_id: d }).eq("categoria_id", o)).error);
    falhou((await u.supabase.from("categorias").delete().eq("id", o)).error);
    return { ok: true, movidas: data?.length ?? 0 } as const;
  });
}

// ---------------------------------------------------------------- contas
export async function salvarConta(e: {
  id?: string;
  nome: string;
  tipo: string;
  diaVencimento: number | null;
  titularId?: string | null;
  final?: string;
}): Promise<R> {
  return comUsuario(async (u) => {
    const dados = {
      titular_id: uuid.nullable().parse(e.titularId ?? null),
      final_conta:
        z
          .string()
          .trim()
          .regex(/^[0-9Xx-]{0,6}$/, "Informe só o final da conta: até 6 números.")
          .parse(e.final ?? "") || null,
      nome: nome.parse(e.nome),
      tipo: z.enum(["corrente", "cartao", "carteira", "investimento"]).parse(e.tipo),
      dia_vencimento: dia.parse(e.diaVencimento),
    };
    mudou(
      e.id ? await u.supabase.from("contas").update(dados).eq("id", uuid.parse(e.id)).select("id") : await u.supabase.from("contas").insert(dados).select("id"),
    );
    return { ok: true } as const;
  });
}

export async function arquivarConta(id: string): Promise<R> {
  return comUsuario(async (u) => {
    const { count } = await u.supabase.from("contas").select("id", { count: "exact", head: true }).eq("arquivada", false);
    if ((count ?? 0) <= 1) throw new ErroVisivel("Você precisa de pelo menos uma conta ativa.");
    mudou(await u.supabase.from("contas").update({ arquivada: true }).eq("id", uuid.parse(id)).select("id"));
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------- pessoas
export async function renomearPessoa(id: string, novo: string): Promise<R> {
  return comUsuario(async (u) => {
    const n = capitalizar(nome.parse(novo));
    const r = await u.supabase
      .from("pessoas")
      .update({ nome: n, nome_normalizado: normalizar(n) })
      .eq("id", uuid.parse(id))
      .select("id");
    mudou(r, "Já existe uma pessoa com esse nome. Use “Juntar”.");
    return { ok: true } as const;
  });
}

export async function juntarPessoas(origemId: string, destinoId: string): Promise<R> {
  return comUsuario(async (u) => {
    const [o, d] = [uuid.parse(origemId), uuid.parse(destinoId)];
    if (o === d) throw new ErroVisivel("Escolha uma pessoa diferente.");
    falhou((await u.supabase.from("transacoes").update({ pessoa_id: d }).eq("pessoa_id", o)).error);
    falhou((await u.supabase.from("recorrencias").update({ pessoa_id: d }).eq("pessoa_id", o)).error);
    falhou((await u.supabase.from("pessoas").delete().eq("id", o)).error);
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------- recorrências
export async function salvarRecorrencia(e: {
  descricao: string;
  tipo: "entrada" | "saida" | "investimento";
  valorCentavos: number;
  categoriaId: string | null;
  frequencia: "semanal" | "mensal" | "anual";
  proximaData: string;
}): Promise<R> {
  return comUsuario(async (u) => {
    const data = dataISO.parse(e.proximaData);
    const { error } = await u.supabase.from("recorrencias").insert({
      descricao: z.string().trim().min(1, "Digite a descrição").max(120).parse(e.descricao),
      tipo: z.enum(["entrada", "saida", "investimento"]).parse(e.tipo),
      valor_centavos: valor.parse(e.valorCentavos),
      categoria_id: e.tipo === "saida" && e.categoriaId ? uuid.parse(e.categoriaId) : null,
      frequencia: z.enum(["semanal", "mensal", "anual"]).parse(e.frequencia),
      dia: Number(data.slice(8)),
      proxima_data: data,
    });
    falhou(error);
    return { ok: true } as const;
  });
}

export async function alternarRecorrencia(id: string, ativa: boolean): Promise<R> {
  return comUsuario(async (u) => {
    mudou(await u.supabase.from("recorrencias").update({ ativa }).eq("id", uuid.parse(id)).select("id"));
    return { ok: true } as const;
  });
}

export async function excluirRecorrencia(id: string): Promise<R> {
  return comUsuario(async (u) => {
    falhou((await u.supabase.from("recorrencias").delete().eq("id", uuid.parse(id))).error);
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------- metas
export async function salvarMeta(e: {
  nome: string;
  tipo: "limite_categoria" | "guardar" | "investir";
  categoriaId: string | null;
  valorCentavos: number;
  prazo: string | null;
}): Promise<R> {
  return comUsuario(async (u) => {
    const tipo = z.enum(["limite_categoria", "guardar", "investir"]).parse(e.tipo);
    if (tipo === "limite_categoria" && !e.categoriaId) throw new ErroVisivel("Escolha a categoria.");
    const { error } = await u.supabase.from("metas").insert({
      nome: z.string().trim().max(60).parse(e.nome) || null,
      tipo,
      categoria_id: tipo === "limite_categoria" ? uuid.parse(e.categoriaId) : null,
      valor_centavos: valor.parse(e.valorCentavos),
      prazo: e.prazo ? dataISO.parse(e.prazo) : null,
    });
    falhou(error);
    return { ok: true } as const;
  });
}

export async function excluirMeta(id: string): Promise<R> {
  return comUsuario(async (u) => {
    falhou((await u.supabase.from("metas").delete().eq("id", uuid.parse(id))).error);
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------- exportação
export async function exportarTudo() {
  const u = await usuarioAtual();
  if (!u) return [];
  const [comData, semData] = await Promise.all([transacoesDoPeriodo(u.supabase, "1900-01-01", "2999-12-31"), transacoesSemData(u.supabase)]);
  return [...semData, ...comData];
}
