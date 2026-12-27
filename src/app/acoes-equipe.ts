"use server";

// Empresa, membros, centros de custo e o histórico geral.
// Toda escrita passa pelo RLS (empresa atual + papel). As checagens aqui só dão mensagens melhores.

import { z } from "zod";
import { semErro } from "@/lib/dados";
import { ErroVisivel } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import { PADRAO_USUARIO } from "@/lib/login";
import { capitalizar } from "@/lib/financas/texto";
import type { Papel } from "@/lib/tipos-app";
import { descreverMudancas, type Mudanca } from "@/lib/atividade";
import { erroBanco, executar, exigirPapel, type R } from "@/lib/acao-equipe";

const uuid = z.uuid();
const papel = z.enum(["admin", "editor", "visualizador"]);

// ---------------------------------------------------------------- empresa
export async function salvarEmpresa(e: { nome: string; documento: string; logoUrl: string }): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    const { data: atual } = await u.supabase.rpc("empresa_atual");
    const dados = {
      nome: z.string().trim().min(1, "Digite o nome da empresa").max(80).parse(e.nome),
      documento: z.string().trim().max(20).parse(e.documento) || null,
      logo_url: e.logoUrl.trim() ? z.url({ protocol: /^https$/, message: "O logo precisa ser um endereço https://" }).parse(e.logoUrl.trim()) : null,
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
    if (error) throw new ErroVisivel("Você não faz parte dessa empresa.");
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
    // O banco confere de novo se quem chama é administrador e se cabe no plano.
    const { error } = await u.supabase.rpc("criar_membro", {
      p_usuario: m.usuario,
      p_senha: m.senha,
      p_nome: capitalizar(m.nome),
      p_papel: m.papel,
      p_cargo: m.cargo,
    });
    if (error) {
      if (error.message.includes("usuario_existe")) throw new ErroVisivel("Esse usuário já existe. Escolha outro nome de usuário.");
      if (error.message.includes("senha_fraca")) throw new ErroVisivel("Essa senha é fácil de adivinhar. Misture palavras, números ou símbolos.");
      if (error.message.includes("limite_do_plano")) throw new ErroVisivel("O plano da empresa não permite mais pessoas.");
      if (error.code === "42501") throw new ErroVisivel("Só administradores podem fazer isso.");
      throw new ErroVisivel("Não foi possível criar a conta agora.");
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
    const { data, error } = await u.supabase
      .from("membros")
      .update(dados)
      .eq("empresa_id", empresaId as string)
      .eq("usuario_id", uuid.parse(usuarioId))
      .select("usuario_id");
    erroBanco(error);
    if (!data?.length) throw new ErroVisivel("Essa pessoa não está mais na equipe. Atualize a página.");
    return { ok: true };
  });
}

export async function removerMembro(usuarioId: string): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin"]);
    if (usuarioId === u.id) throw new ErroVisivel("Para sair da empresa, peça a outro administrador.");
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

// ---------------------------------------------------------------- histórico geral
export interface EventoAuditoria {
  id: number;
  usuarioId: string | null;
  tabela: string;
  acao: string;
  quando: string;
  /** Nome ou descrição do registro */
  resumo: string;
  /** O que mudou: valor anterior e valor novo */
  mudancas: Mudanca[];
}

const POR_PAGINA = 100;

/** Log administrativo da empresa (só admins conseguem ler tudo; o RLS garante). */
export async function registroDeAuditoria(filtro: { pagina?: number; tabela?: string } = {}): Promise<EventoAuditoria[]> {
  const u = await usuarioAtual();
  if (!u) return [];
  const inicio = (Math.max(1, Math.trunc(filtro.pagina ?? 1) || 1) - 1) * POR_PAGINA;
  let consulta = u.supabase.from("auditoria").select("id, usuario_id, tabela, acao, antes, depois, criado_em");
  if (filtro.tabela) consulta = consulta.eq("tabela", filtro.tabela);
  // Um a mais do que cabe na página: diz se existe a próxima.
  const { data } = semErro(
    await consulta
      .order("criado_em", { ascending: false })
      .order("id", { ascending: false })
      .range(inicio, inicio + POR_PAGINA),
    "histórico de alterações",
  );
  return (data ?? []).map((a) => {
    const linha = (a.depois ?? a.antes ?? {}) as Record<string, unknown>;
    const nome = String(linha.descricao ?? linha.nome ?? "");
    return {
      id: a.id,
      usuarioId: a.usuario_id,
      tabela: a.tabela,
      acao: a.acao,
      quando: a.criado_em,
      resumo: nome,
      mudancas: a.acao === "alterou" ? descreverMudancas(a.antes ?? {}, a.depois ?? {}) : [],
    };
  });
}
