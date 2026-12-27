"use server";

// O caminho de um lançamento na equipe: situação, responsável, comentários e histórico.
// Toda escrita passa pelo RLS (empresa atual + papel). As checagens aqui só dão mensagens melhores.

import { z } from "zod";
import { semErro } from "@/lib/dados";
import { ErroVisivel } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import type { Prioridade, StatusLancamento } from "@/lib/tipos-app";
import { descreverMudancas, type Mudanca } from "@/lib/atividade";
import { erroBanco, executar, exigirPapel, type R } from "@/lib/acao-equipe";

const uuid = z.uuid();
const status = z.enum(["pendente", "em_revisao", "aprovado", "pago", "cancelado"]);
const prioridade = z.enum(["baixa", "media", "alta", "urgente"]);

export async function atualizarFluxo(
  ids: string[],
  mudanca: {
    status?: StatusLancamento;
    prioridade?: Prioridade;
    responsavelId?: string | null;
    centroCustoId?: string | null;
    empreendimentoId?: string | null;
    conferido?: boolean;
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
      ...(mudanca.conferido !== undefined && { conferido: z.boolean().parse(mudanca.conferido) }),
    };
    if (!Object.keys(dados).length) return { ok: true, alterados: 0 };
    let alterados = 0;
    // Em lotes: o endereço da chamada tem limite de tamanho.
    for (let i = 0; i < lista.length; i += 150) {
      const { data, error } = await u.supabase
        .from("transacoes")
        .update(dados)
        .in("id", lista.slice(i, i + 150))
        .select("id");
      if (error?.code === "23503") throw new ErroVisivel("Essa opção não existe mais na empresa. Atualize a página.");
      erroBanco(error);
      alterados += data?.length ?? 0;
    }
    return { ok: true, alterados };
  });
}

// ---------------------------------------------------------------- comentários e histórico
export async function comentar(transacaoId: string, texto: string): Promise<R> {
  return executar(async (u) => {
    await exigirPapel(u, ["admin", "editor"]);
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
    if (!data?.length) throw new ErroVisivel("Só quem escreveu (ou um admin) pode apagar.");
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
  for (const r of [coment, audit, arquivos]) semErro(r, "atividade");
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
