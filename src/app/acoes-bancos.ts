"use server";

// Conexões com instituições. Só falam com o provedor pela interface de src/lib/bancos: trocar o provedor não muda nada aqui.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { bancosDisponiveis, obterProvedor, provedorAtual } from "@/lib/bancos/indice";
import { sincronizarConta } from "@/lib/bancos/sincronizar";
import { ErroProvedor, type TransacaoDoBanco } from "@/lib/bancos/tipos";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { ErroVisivel, mensagemSegura } from "@/lib/seguranca";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

const uuid = z.uuid();
const externa = z.string().min(1).max(200);
const GENERICA = "Não foi possível concluir agora. Tente de novo.";

async function executar<T extends object>(exigeEditar: boolean, f: (u: Sessao) => Promise<{ ok: true } & T>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    if (exigeEditar) {
      const { data: pode } = await u.supabase.rpc("pode_editar");
      if (!pode) throw new ErroVisivel("Seu acesso é só de consulta.");
    }
    const r = await f(u);
    if (exigeEditar) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof ErroProvedor) return { ok: false, erro: e.message };
    return { ok: false, erro: e instanceof z.ZodError ? "Algum dado não chegou certo. Atualize a página e tente de novo." : mensagemSegura(e, GENERICA) };
  }
}

async function conexaoAtiva(u: Sessao, id: string) {
  const { data } = await u.supabase
    .from("conexoes_bancarias")
    .select("id, provedor, instituicao, externo_id")
    .eq("id", uuid.parse(id))
    .eq("situacao", "ativa")
    .maybeSingle<{ id: string; provedor: string; instituicao: string; externo_id: string }>();
  if (!data) throw new ErroVisivel("Essa conexão foi desfeita. Atualize a página.");
  return { ...data, api: obterProvedor(data.provedor) };
}

export async function conectarInstituicao(instituicaoId: string): Promise<R> {
  return executar(true, async (u) => {
    if (!bancosDisponiveis()) throw new ErroVisivel("A conexão com bancos ainda não está disponível.");
    const provedor = provedorAtual();
    const { externoId, instituicao } = await provedor.conectar(externa.parse(instituicaoId));
    const { data: jaTem } = await u.supabase
      .from("conexoes_bancarias")
      .select("id")
      .eq("provedor", provedor.id)
      .eq("instituicao", instituicao)
      .eq("situacao", "ativa")
      .limit(1);
    const { error } = jaTem?.length
      ? { error: null }
      : await u.supabase.from("conexoes_bancarias").insert({ provedor: provedor.id, instituicao, externo_id: externoId });
    if (jaTem?.length || error) {
      // Não deixa no provedor uma conexão que o Saldo não conhece.
      await provedor.desconectar(externoId);
      throw jaTem?.length ? new ErroVisivel("Essa instituição já está conectada.") : new Error(error!.code);
    }
    return { ok: true };
  });
}

/** Liga uma conta do banco a uma conta do Saldo. contaId null cria a conta. */
export async function ligarContaDoBanco(conexaoId: string, contaExterna: string, contaId: string | null): Promise<R> {
  return executar(true, async (u) => {
    const conexao = await conexaoAtiva(u, conexaoId);
    const doBanco = (await conexao.api.contas(conexao.externo_id)).find((c) => c.id === externa.parse(contaExterna));
    if (!doBanco) throw new ErroVisivel("O banco não encontrou essa conta.");
    const ligacao = { conexao_id: conexao.id, conta_externa: doBanco.id };
    if (contaId === null) {
      const nome = `${doBanco.nome} · ${conexao.instituicao}`.slice(0, 60);
      const { error } = await u.supabase.from("contas").insert({ nome, tipo: doBanco.tipo, final_conta: doBanco.final, ...ligacao });
      if (error) throw error.code === "23505" ? new ErroVisivel("Essa conta do banco já está ligada.") : new Error(error.code);
      return { ok: true };
    }
    const { data, error } = await u.supabase
      .from("contas")
      .update(ligacao)
      .eq("id", uuid.parse(contaId))
      .eq("arquivada", false)
      .is("conexao_id", null)
      .select("id");
    if (error) throw error.code === "23505" ? new ErroVisivel("Essa conta do banco já está ligada.") : new Error(error.code);
    if (!data.length) throw new ErroVisivel("Essa conta já está ligada a um banco ou foi arquivada.");
    return { ok: true };
  });
}

export async function desligarContaDoBanco(contaId: string): Promise<R> {
  return executar(true, async (u) => {
    const { data, error } = await u.supabase.from("contas").update({ conexao_id: null, conta_externa: null }).eq("id", uuid.parse(contaId)).select("id");
    if (error || !data.length) throw new ErroVisivel("Conta não encontrada.");
    return { ok: true };
  });
}

/** Busca as transações novas de todas as contas ligadas. Uma conta com erro não impede as outras. */
export async function sincronizarConexao(conexaoId: string): Promise<R<{ importadas: number; ignoradas: number; comErro: number; falhas: string[] }>> {
  return executar(true, async (u) => {
    const conexao = await conexaoAtiva(u, conexaoId);
    const { data: contas, error } = await u.supabase
      .from("contas")
      .select("id, nome, conta_externa, final_conta")
      .eq("conexao_id", conexao.id)
      .order("criado_em")
      .returns<{ id: string; nome: string; conta_externa: string; final_conta: string | null }[]>();
    if (error) throw new Error(error.code);
    if (!contas.length) throw new ErroVisivel("Ligue pelo menos uma conta antes de sincronizar.");
    const total = { importadas: 0, ignoradas: 0, comErro: 0, falhas: [] as string[] };
    for (const c of contas) {
      const { data: ultimo } = await u.supabase
        .from("extratos")
        .select("fim")
        .eq("conta_id", c.id)
        .eq("origem", conexao.provedor)
        .is("cancelado_em", null)
        .order("fim", { ascending: false })
        .limit(1)
        .maybeSingle<{ fim: string }>();
      const r = await sincronizarConta(
        u.supabase,
        conexao.api,
        {
          conexaoId: conexao.id,
          externoId: conexao.externo_id,
          contaExterna: c.conta_externa,
          contaId: c.id,
          contaBanco: `${conexao.instituicao}${c.final_conta ? ` · final ${c.final_conta}` : ""}`.slice(0, 40),
        },
        ultimo?.fim ?? null,
        hojeISO(),
      );
      if (r.ok) {
        total.importadas += r.resultado.importadas;
        total.ignoradas += r.resultado.ignoradas;
        total.comErro += r.resultado.comErro;
      } else total.falhas.push(`${c.nome}: ${r.erro}`);
    }
    return { ok: true, ...total };
  });
}

/** Consulta direta ao banco, uma página por vez. Não grava nada. */
export async function consultarTransacoes(
  conexaoId: string,
  contaExterna: string,
  cursor: string | null,
): Promise<R<{ itens: TransacaoDoBanco[]; proximo: string | null; de: string; ate: string }>> {
  return executar(false, async (u) => {
    const conexao = await conexaoAtiva(u, conexaoId);
    const periodo = { de: somarDias(hojeISO(), -90), ate: hojeISO() };
    const r = await conexao.api.transacoes(conexao.externo_id, externa.parse(contaExterna), {
      ...periodo,
      cursor: z.string().max(500).nullable().parse(cursor),
    });
    return { ok: true, ...r, ...periodo };
  });
}

/** Desfaz a conexão. As contas, os extratos e os lançamentos continuam. */
export async function desconectarInstituicao(conexaoId: string): Promise<R> {
  return executar(true, async (u) => {
    const conexao = await conexaoAtiva(u, conexaoId);
    await conexao.api.desconectar(conexao.externo_id);
    const soltas = await u.supabase.from("contas").update({ conexao_id: null, conta_externa: null }).eq("conexao_id", conexao.id);
    if (soltas.error) throw new Error(soltas.error.code);
    const { error } = await u.supabase
      .from("conexoes_bancarias")
      .update({ situacao: "desconectada", desconectada_em: new Date().toISOString() })
      .eq("id", conexao.id);
    if (error) throw new Error(error.code);
    return { ok: true };
  });
}
