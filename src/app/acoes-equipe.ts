"use server";

// Ações de colaboração: fluxo dos lançamentos, comentários, histórico, empresa, membros e centros de custo.
// Toda escrita passa pelo RLS (empresa atual + papel). As checagens aqui só dão mensagens melhores.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { clienteAdmin } from "@/lib/supabase/admin";
import { emailDoUsuario, PADRAO_USUARIO } from "@/lib/login";
import { capitalizar } from "@/lib/financas/texto";
import type { Papel, Prioridade, StatusLancamento } from "@/lib/tipos-app";
import { descreverMudancas, type Mudanca } from "@/lib/atividade";

const uuid = z.uuid();
const status = z.enum(["pendente", "em_revisao", "aprovado", "pago", "cancelado"]);
const prioridade = z.enum(["baixa", "media", "alta", "urgente"]);
const papel = z.enum(["admin", "editor", "visualizador"]);

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

async function executar<T extends object>(f: (u: Sessao) => Promise<R<T>>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    const r = await f(u);
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos" };
    return { ok: false, erro: e instanceof Error ? e.message : "Algo deu errado" };
  }
}

async function papelAtual(u: Sessao): Promise<Papel | null> {
  const { data } = await u.supabase.rpc("papel_atual");
  return (data as Papel | null) ?? null;
}

async function exigirPapel(u: Sessao, permitidos: Papel[]) {
  const p = await papelAtual(u);
  if (!p || !permitidos.includes(p)) {
    throw new Error(permitidos.includes("editor") ? "Seu acesso é só de leitura nesta empresa." : "Só administradores podem fazer isso.");
  }
  return p;
}

function erroBanco(error: { code?: string; message?: string } | null, duplicado = "Já existe um item com esse nome.") {
  if (!error) return;
  if (error.code === "23505") throw new Error(duplicado);
  if (error.code === "P0001" && error.message) throw new Error(error.message); // mensagens das nossas funções SQL
  if (error.code === "42501") throw new Error("Você não tem permissão para isso.");
  throw new Error("Não foi possível salvar.");
}

// ---------------------------------------------------------------- fluxo dos lançamentos
export async function atualizarFluxo(
  ids: string[],
  mudanca: {
    status?: StatusLancamento;
    prioridade?: Prioridade;
    responsavelId?: string | null;
    centroCustoId?: string | null;
    empreendimentoId?: string | null;
  },
): Promise<R<{ alterados: number }>> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin", "editor"]);
    const lista = z.array(uuid).min(1).max(1000).parse(ids);
    const dados = {
      ...(mudanca.status !== undefined && { status: status.parse(mudanca.status) }),
      ...(mudanca.prioridade !== undefined && { prioridade: prioridade.parse(mudanca.prioridade) }),
      ...(mudanca.responsavelId !== undefined && { responsavel_id: mudanca.responsavelId === null ? null : uuid.parse(mudanca.responsavelId) }),
      ...(mudanca.centroCustoId !== undefined && { centro_custo_id: uuid.nullable().parse(mudanca.centroCustoId) }),
      ...(mudanca.empreendimentoId !== undefined && { empreendimento_id: uuid.nullable().parse(mudanca.empreendimentoId) }),
    };
    if (!Object.keys(dados).length) return { ok: true, alterados: 0 };
    const { data, error } = await u.supabase.from("transacoes").update(dados).in("id", lista).select("id");
    if (error?.code === "23503") throw new Error("Essa opção não existe mais na empresa. Atualize a página.");
    erroBanco(error);
    return { ok: true, alterados: data?.length ?? 0 };
  });
}

// ---------------------------------------------------------------- comentários e histórico
export async function comentar(transacaoId: string, texto: string): Promise<R> {
  return executar(async (u) => {
    const t = z.string().trim().min(1, "Escreva o comentário").max(2000, "Comentário longo demais").parse(texto);
    const { error } = await u.supabase.from("comentarios").insert({ transacao_id: uuid.parse(transacaoId), texto: t });
    erroBanco(error);
    return { ok: true };
  });
}

export async function excluirComentario(id: string): Promise<R> {
  return executar(async (u) => {
    const { data, error } = await u.supabase.from("comentarios").delete().eq("id", uuid.parse(id)).select("id");
    erroBanco(error);
    if (!data?.length) throw new Error("Só quem escreveu (ou um admin) pode apagar.");
    return { ok: true };
  });
}

export interface ItemAtividade {
  id: string;
  tipo: "comentario" | "criou" | "alterou" | "excluiu" | "anexou" | "removeu-anexo";
  autorId: string | null;
  quando: string;
  texto?: string;
  mudancas?: Mudanca[];
}

/** Comentários + alterações de um lançamento, do mais antigo para o mais novo. */
export async function atividadeDoLancamento(transacaoId: string): Promise<ItemAtividade[]> {
  const u = await usuarioAtual();
  if (!u) return [];
  const id = uuid.parse(transacaoId);
  const [coment, audit, arquivos] = await Promise.all([
    u.supabase.from("comentarios").select("id, autor_id, texto, criado_em").eq("transacao_id", id).order("criado_em").limit(200),
    u.supabase
      .from("auditoria")
      .select("id, usuario_id, acao, antes, depois, criado_em")
      .eq("tabela", "transacoes")
      .eq("registro_id", id)
      .order("criado_em")
      .limit(200),
    u.supabase
      .from("auditoria")
      .select("id, usuario_id, acao, antes, depois, criado_em")
      .eq("tabela", "anexos")
      .in("acao", ["criou", "excluiu"])
      .or(`depois->>transacao_id.eq.${id},antes->>transacao_id.eq.${id}`)
      .order("criado_em")
      .limit(100),
  ]);
  const itens: ItemAtividade[] = [
    ...(coment.data ?? []).map((c) => ({ id: c.id, tipo: "comentario" as const, autorId: c.autor_id, quando: c.criado_em, texto: c.texto })),
    ...(audit.data ?? []).map((a) => ({
      id: `a${a.id}`,
      tipo: a.acao as ItemAtividade["tipo"],
      autorId: a.usuario_id,
      quando: a.criado_em,
      mudancas: a.acao === "alterou" ? descreverMudancas(a.antes ?? {}, a.depois ?? {}) : undefined,
    })),
  ];
  for (const a of arquivos.data ?? []) {
    const linha = (a.depois ?? a.antes ?? {}) as Record<string, unknown>;
    itens.push({
      id: `f${a.id}`,
      tipo: a.acao === "criou" ? "anexou" : "removeu-anexo",
      autorId: a.usuario_id,
      quando: a.criado_em,
      texto: String(linha.nome ?? ""),
    });
  }
  return itens.sort((a, b) => a.quando.localeCompare(b.quando));
}

export interface EventoAuditoria {
  id: number;
  usuarioId: string | null;
  tabela: string;
  acao: string;
  quando: string;
  resumo: string;
}

/** Log administrativo da empresa (só admins conseguem ler tudo; o RLS garante). */
export async function registroDeAuditoria(limite = 100): Promise<EventoAuditoria[]> {
  const u = await usuarioAtual();
  if (!u) return [];
  const { data } = await u.supabase
    .from("auditoria")
    .select("id, usuario_id, tabela, acao, antes, depois, criado_em")
    .order("criado_em", { ascending: false })
    .limit(Math.min(500, Math.max(1, limite)));
  return (data ?? []).map((a) => {
    const linha = (a.depois ?? a.antes ?? {}) as Record<string, unknown>;
    const nome = String(linha.descricao ?? linha.nome ?? "");
    const mud = a.acao === "alterou" ? descreverMudancas(a.antes ?? {}, a.depois ?? {}).map((m) => m.campo) : [];
    return {
      id: a.id,
      usuarioId: a.usuario_id,
      tabela: a.tabela,
      acao: a.acao,
      quando: a.criado_em,
      resumo: [nome, mud.length ? `(${mud.join(", ")})` : ""].filter(Boolean).join(" "),
    };
  });
}

// ---------------------------------------------------------------- empresa
export async function salvarEmpresa(e: { nome: string; documento: string; logoUrl: string; moeda: string }): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    const { data: atual } = await u.supabase.rpc("empresa_atual");
    const dados = {
      nome: z.string().trim().min(1, "Digite o nome da empresa").max(80).parse(e.nome),
      documento: z.string().trim().max(20).parse(e.documento) || null,
      logo_url: e.logoUrl.trim() ? z.url({ protocol: /^https$/, message: "O logo precisa ser um endereço https://" }).parse(e.logoUrl.trim()) : null,
      moeda: z.enum(["BRL", "USD", "EUR"]).parse(e.moeda),
    };
    const { error } = await u.supabase
      .from("empresas")
      .update(dados)
      .eq("id", atual as string);
    erroBanco(error);
    return { ok: true };
  });
}

export async function trocarEmpresa(empresaId: string): Promise<R> {
  return executar(async (u) => {
    const { error } = await u.supabase.rpc("trocar_empresa", { empresa: uuid.parse(empresaId) });
    if (error) throw new Error("Você não faz parte dessa empresa.");
    return { ok: true };
  });
}

export async function criarEmpresa(nome: string): Promise<R> {
  return executar(async (u) => {
    const n = z.string().trim().min(1, "Digite o nome da empresa").max(80).parse(nome);
    const { error } = await u.supabase.rpc("criar_empresa", { nome_empresa: n });
    erroBanco(error);
    return { ok: true };
  });
}

// ---------------------------------------------------------------- membros
const esquemaMembro = z.object({
  nome: z.string().trim().min(2, "Digite o nome").max(60),
  usuario: z.string().trim().toLowerCase().regex(PADRAO_USUARIO, "Usuário: 3 a 40 letras minúsculas, números, ponto ou hífen"),
  senha: z.string().min(10, "A senha inicial precisa de pelo menos 10 caracteres").max(72),
  papel,
  cargo: z.string().trim().max(60),
});

/**
 * Cria a conta de um colaborador já dentro da empresa atual.
 * O login do app é por usuário e senha (sem e-mail), então o admin define uma senha inicial
 * e a pessoa troca em Ajustes › Conta no primeiro acesso.
 */
export async function adicionarMembro(entrada: z.input<typeof esquemaMembro>): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    const m = esquemaMembro.parse(entrada);
    const admin = clienteAdmin();
    if (!admin) throw new Error("Para convidar pessoas, configure SUPABASE_SERVICE_ROLE_KEY no servidor (veja o README).");
    const { data: empresaId } = await u.supabase.rpc("empresa_atual");
    if (!empresaId) throw new Error("Escolha uma empresa primeiro.");

    // Limite do plano (estrutura pronta para cobrança)
    const { data: emp } = await u.supabase.from("empresas").select("plano:planos(limite_membros, nome)").eq("id", empresaId).single();
    const plano = (emp?.plano ?? null) as unknown as { limite_membros: number | null; nome: string } | null;
    if (plano?.limite_membros) {
      const { count } = await u.supabase.from("membros").select("usuario_id", { count: "exact", head: true }).eq("empresa_id", empresaId);
      if ((count ?? 0) >= plano.limite_membros) throw new Error(`O plano ${plano.nome} permite até ${plano.limite_membros} pessoas.`);
    }

    const { error } = await admin.auth.admin.createUser({
      email: emailDoUsuario(m.usuario),
      password: m.senha,
      email_confirm: true,
      user_metadata: { nome: capitalizar(m.nome) },
      app_metadata: { empresa_id: empresaId, papel: m.papel, cargo: m.cargo || null },
    });
    if (error) {
      if (error.code === "email_exists" || /already/i.test(error.message)) throw new Error("Esse usuário já existe. Escolha outro nome de usuário.");
      if (error.code === "weak_password") throw new Error("Senha fraca demais. Misture letras e números.");
      throw new Error("Não foi possível criar a conta agora.");
    }
    return { ok: true };
  });
}

export async function alterarMembro(usuarioId: string, mudanca: { papel?: Papel; cargo?: string }): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    const dados = {
      ...(mudanca.papel && { papel: papel.parse(mudanca.papel) }),
      ...(mudanca.cargo !== undefined && { cargo: z.string().trim().max(60).parse(mudanca.cargo) || null }),
    };
    const { data: empresaId } = await u.supabase.rpc("empresa_atual");
    const { error } = await u.supabase
      .from("membros")
      .update(dados)
      .eq("empresa_id", empresaId as string)
      .eq("usuario_id", uuid.parse(usuarioId));
    erroBanco(error);
    return { ok: true };
  });
}

export async function removerMembro(usuarioId: string): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    if (usuarioId === u.id) throw new Error("Para sair da empresa, peça a outro administrador.");
    const { data: empresaId } = await u.supabase.rpc("empresa_atual");
    const { error } = await u.supabase
      .from("membros")
      .delete()
      .eq("empresa_id", empresaId as string)
      .eq("usuario_id", uuid.parse(usuarioId));
    erroBanco(error);
    return { ok: true };
  });
}

// ---------------------------------------------------------------- centros de custo e empreendimentos
const tabelaAgrupador = z.enum(["centros_custo", "empreendimentos"]);
export type TabelaAgrupador = z.infer<typeof tabelaAgrupador>;

export async function salvarAgrupador(tabela: TabelaAgrupador, e: { id?: string; nome: string; codigo: string }): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin", "editor"]);
    const t = tabelaAgrupador.parse(tabela);
    const dados = { nome: z.string().trim().min(1, "Digite o nome").max(60).parse(e.nome), codigo: z.string().trim().max(20).parse(e.codigo) || null };
    const { error } = e.id ? await u.supabase.from(t).update(dados).eq("id", uuid.parse(e.id)) : await u.supabase.from(t).insert(dados);
    erroBanco(error, `Já existe um ${t === "empreendimentos" ? "empreendimento" : "centro de custo"} com esse nome (veja também os arquivados).`);
    return { ok: true };
  });
}

/** Arquivado some das escolhas novas, mas continua nos lançamentos e relatórios antigos. */
export async function arquivarAgrupador(tabela: TabelaAgrupador, id: string, arquivado: boolean): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin", "editor"]);
    const { error } = await u.supabase
      .from(tabelaAgrupador.parse(tabela))
      .update({ arquivado: z.boolean().parse(arquivado) })
      .eq("id", uuid.parse(id));
    erroBanco(error);
    return { ok: true };
  });
}
