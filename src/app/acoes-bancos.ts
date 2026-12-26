"use server";

// Conexões com instituições. Só falam com o provedor pela interface de src/lib/bancos: trocar o provedor não muda nada aqui.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { obterProvedor, provedorAtual } from "@/lib/bancos/indice";
import { itensNaConta } from "@/lib/bancos/fontes";
import { lancarNovos } from "@/lib/bancos/lancar";
import { sincronizarConta } from "@/lib/bancos/sincronizar";
import { ErroProvedor, type TransacaoDoBanco } from "@/lib/bancos/tipos";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { ErroVisivel, mensagemSegura, registrarErro } from "@/lib/seguranca";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

const uuid = z.uuid();
const externa = z.string().min(1).max(200);
const GENERICA = "Não foi possível concluir agora. Tente de novo.";

async function executar<T extends object>(exigeEditar: boolean | "sem recarregar", f: (u: Sessao) => Promise<{ ok: true } & T>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    if (exigeEditar) {
      const { data: pode } = await u.supabase.rpc("pode_editar");
      if (!pode) throw new ErroVisivel("Seu acesso é só de consulta.");
    }
    const r = await f(u);
    if (exigeEditar === true) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof ErroProvedor) return { ok: false, erro: e.message };
    return { ok: false, erro: e instanceof z.ZodError ? "Algum dado não chegou certo. Atualize a página e tente de novo." : mensagemSegura(e, GENERICA) };
  }
}

async function empresaAtual(u: Sessao): Promise<string> {
  const { data } = await u.supabase.rpc("empresa_atual");
  if (!data) throw new ErroVisivel("Sua sessão expirou. Entre de novo.");
  return data as string;
}

async function conexaoAtiva(u: Sessao, id: string) {
  const [{ data }, empresa] = await Promise.all([
    u.supabase
      .from("conexoes_bancarias")
      .select("id, provedor, instituicao, externo_id, lancar_desde")
      .eq("id", uuid.parse(id))
      .eq("situacao", "ativa")
      .maybeSingle<{ id: string; provedor: string; instituicao: string; externo_id: string; lancar_desde: string | null }>(),
    empresaAtual(u),
  ]);
  if (!data) throw new ErroVisivel("Essa conexão foi desfeita. Atualize a página.");
  return { ...data, api: obterProvedor(data.provedor, empresa) };
}

/** instituicaoId é a da lista ou, nos provedores que pedem, o código da conexão. */
export async function conectarInstituicao(instituicaoId: string): Promise<R> {
  return executar(true, async (u) => {
    const provedor = provedorAtual(await empresaAtual(u));
    if (!provedor) throw new ErroVisivel("A conexão com bancos ainda não está disponível.");
    const { externoId, instituicao } = await provedor.conectar(externa.parse(instituicaoId));
    const { data: jaTem } = await u.supabase
      .from("conexoes_bancarias")
      .select("id")
      .eq("provedor", provedor.id)
      .eq(provedor.porCodigo ? "externo_id" : "instituicao", provedor.porCodigo ? externoId : instituicao)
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

/** Com as compras do cartão chegando uma a uma, contar também a fatura somaria o mesmo gasto duas vezes. */
async function contarPorCompra(u: Sessao): Promise<boolean> {
  const { data, error } = await u.supabase.from("usuarios").update({ modo_cartao: "por_compra" }).eq("id", u.id).eq("modo_cartao", "so_fatura").select("id");
  if (error) throw new Error(error.code);
  return data.length > 0;
}

/** Liga uma conta do banco a uma conta do Saldo. contaId null cria a conta. */
export async function ligarContaDoBanco(conexaoId: string, contaExterna: string, contaId: string | null): Promise<R<{ porCompra: boolean }>> {
  return executar(true, async (u) => {
    const conexao = await conexaoAtiva(u, conexaoId);
    const doBanco = (await conexao.api.contas(conexao.externo_id)).find((c) => c.id === externa.parse(contaExterna));
    if (!doBanco) throw new ErroVisivel("O banco não encontrou essa conta.");
    const ligacao = { conexao_id: conexao.id, conta_externa: doBanco.id };
    const ligada = async () => ({ ok: true as const, porCompra: doBanco.tipo === "cartao" && (await contarPorCompra(u)) });
    if (contaId === null) {
      // "MeuPluggy" é o nome do acesso pessoal, não o do banco.
      const nome = (conexao.instituicao === "MeuPluggy" ? doBanco.nome : `${doBanco.nome} · ${conexao.instituicao}`).slice(0, 60);
      const { error } = await u.supabase.from("contas").insert({ nome, tipo: doBanco.tipo, final_conta: doBanco.final || null, ...ligacao });
      if (error) throw error.code === "23505" ? new ErroVisivel("Essa conta do banco já está ligada.") : new Error(error.code);
      return ligada();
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
    return ligada();
  });
}

export async function desligarContaDoBanco(contaId: string): Promise<R> {
  return executar(true, async (u) => {
    const { data, error } = await u.supabase.from("contas").update({ conexao_id: null, conta_externa: null }).eq("id", uuid.parse(contaId)).select("id");
    if (error || !data.length) throw new ErroVisivel("Conta não encontrada.");
    return { ok: true };
  });
}

type Total = { importadas: number; lancadas: number; ignoradas: number; comErro: number; falhas: string[] };

/** Busca as transações novas de todas as contas ligadas. Uma conta com erro não impede as outras. */
async function trazerNovas(u: Sessao, conexao: Awaited<ReturnType<typeof conexaoAtiva>>): Promise<Total> {
  const { data: contas, error } = await u.supabase
    .from("contas")
    .select("id, nome, conta_externa, final_conta")
    .eq("conexao_id", conexao.id)
    .order("criado_em")
    .returns<{ id: string; nome: string; conta_externa: string; final_conta: string | null }[]>();
  if (error) throw new Error(error.code);
  if (!contas.length) throw new ErroVisivel("Ligue pelo menos uma conta antes de sincronizar.");
  const total = { importadas: 0, lancadas: 0, ignoradas: 0, comErro: 0, falhas: [] as string[] };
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
      (de, ate) => itensNaConta(u.supabase, c.id, conexao.provedor, de, ate),
    );
    if (r.ok) {
      total.importadas += r.resultado.importadas;
      total.ignoradas += r.resultado.ignoradas;
      total.comErro += r.resultado.comErro;
      if (conexao.lancar_desde && r.resultado.importadas) {
        try {
          total.lancadas += await lancarNovos(u.supabase, r.resultado.extrato, conexao.lancar_desde);
        } catch (e) {
          // As transações já entraram: ficam na Conciliação, como quando isto está desligado.
          registrarErro("lançar do banco", e);
        }
      }
    } else total.falhas.push(`${c.nome}: ${r.erro}`);
  }
  return total;
}

export async function sincronizarConexao(conexaoId: string): Promise<R<Total>> {
  return executar(true, async (u) => ({ ok: true, ...(await trazerNovas(u, await conexaoAtiva(u, conexaoId))) }));
}

/** Liga ou desliga o lançamento sozinho. Vale de hoje em diante: o que já chegou continua na Conciliação. */
export async function lancarSozinho(conexaoId: string, ligar: boolean): Promise<R> {
  return executar(true, async (u) => {
    const { data, error } = await u.supabase
      .from("conexoes_bancarias")
      .update({ lancar_desde: z.boolean().parse(ligar) ? hojeISO() : null })
      .eq("id", uuid.parse(conexaoId))
      .eq("situacao", "ativa")
      .select("id");
    if (error || !data.length) throw new ErroVisivel("Essa conexão foi desfeita. Atualize a página.");
    return { ok: true };
  });
}

/** De quanto em quanto tempo o site procura novidades sozinho. */
const HORAS_ENTRE_BUSCAS = 8;

/** Chamada quando o site abre: atualiza as conexões de verdade que estão há horas sem sincronizar. */
export async function atualizarBancos(): Promise<R<{ importadas: number; lancadas: number; falhas: string[] }>> {
  return executar("sem recarregar", async (u) => {
    const { data, error } = await u.supabase
      .from("conexoes_bancarias")
      .select("id, contas(id), sincronizacoes(terminada_em)")
      .eq("situacao", "ativa")
      .neq("provedor", "simulado")
      .order("terminada_em", { referencedTable: "sincronizacoes", ascending: false })
      .limit(1, { referencedTable: "sincronizacoes" })
      .returns<{ id: string; contas: { id: string }[]; sincronizacoes: { terminada_em: string }[] }[]>();
    if (error) throw new Error(error.code);
    const limite = Date.now() - HORAS_ENTRE_BUSCAS * 3600_000;
    const atrasadas = data.filter((c) => c.contas.length && !(c.sincronizacoes[0] && Date.parse(c.sincronizacoes[0].terminada_em) > limite));
    const total = { importadas: 0, lancadas: 0, falhas: [] as string[] };
    for (const c of atrasadas) {
      const r = await trazerNovas(u, await conexaoAtiva(u, c.id));
      total.importadas += r.importadas;
      total.lancadas += r.lancadas;
      total.falhas.push(...r.falhas);
    }
    if (total.importadas) revalidatePath("/", "layout");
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
