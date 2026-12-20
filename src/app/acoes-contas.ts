"use server";

// Saldo inicial das contas e conciliação com o extrato do banco. O arquivo é lido no navegador: aqui só chegam
// os itens. Quem pode o quê é decidido pelo RLS; as checagens daqui dão mensagens melhores.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { chavesDoExtrato } from "@/lib/financas/conciliacao";
import { ehPagamentoDeFatura } from "@/lib/financas/categorias";
import { chaveDuplicata, normalizar } from "@/lib/financas/texto";
import { ErroVisivel, mensagemSegura } from "@/lib/seguranca";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

const uuid = z.uuid();
const LIMITE = 100_000_000_00;
const dinheiro = z.number().int().min(-LIMITE).max(LIMITE);
const dataISO = z.iso.date();
const ids = z.array(uuid).min(1).max(1000);
const GENERICA = "Não foi possível concluir agora. Tente de novo.";

async function editar<T extends object>(f: (u: Sessao) => Promise<{ ok: true } & T>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    const { data: pode } = await u.supabase.rpc("pode_editar");
    if (!pode) throw new ErroVisivel("Seu acesso é só de leitura nesta empresa.");
    const r = await f(u);
    revalidatePath("/", "layout");
    return r;
  } catch (e) {
    return { ok: false, erro: e instanceof z.ZodError ? "Algum dado do extrato está incompleto. Confira e tente de novo." : mensagemSegura(e, GENERICA) };
  }
}

function falhou(error: { code?: string; message?: string } | null) {
  if (!error) return;
  if (error.code === "P0001" && error.message) throw new ErroVisivel(error.message); // mensagens das nossas funções SQL
  if (error.code === "23505") throw new ErroVisivel("Esse lançamento já está ligado a outro item do extrato. Atualize a página.");
  if (error.code === "23503") throw new ErroVisivel("Essa conta ou categoria não existe mais. Atualize a página.");
  throw new Error(`${error.code}: ${error.message}`);
}

/** Divide em lotes: endereços e respostas do banco têm limite de tamanho. */
function lotes<T>(lista: T[], n: number): T[][] {
  return Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, (i + 1) * n));
}

/** Quanto a conta tinha no começo do dia. data null volta a somar tudo o que foi lançado. */
export async function salvarSaldoInicial(contaId: string, centavos: number, data: string | null): Promise<R> {
  return editar(async (u) => {
    const dia = dataISO.nullable().parse(data);
    const { data: mudou, error } = await u.supabase
      .from("contas")
      .update({ saldo_inicial_centavos: dia ? dinheiro.parse(centavos) : 0, saldo_inicial_data: dia })
      .eq("id", uuid.parse(contaId))
      .select("id");
    falhou(error);
    if (!mudou?.length) throw new ErroVisivel("Conta não encontrada.");
    return { ok: true };
  });
}

const esquemaExtrato = z.object({
  contaId: uuid,
  nomeArquivo: z.string().trim().min(1).max(200),
  contaBanco: z.string().max(40).nullable(),
  inicio: dataISO,
  fim: dataISO,
  saldo: z.object({ centavos: dinheiro, data: dataISO }).nullable(),
  itens: z.array(z.object({ data: dataISO, valorCentavos: dinheiro.refine((v) => v !== 0), descricao: z.string().trim().min(1).max(120) })).max(5000),
});

export async function enviarExtrato(entrada: z.infer<typeof esquemaExtrato>): Promise<R<{ novos: number; repetidos: number }>> {
  return editar(async (u) => {
    const e = esquemaExtrato.parse(entrada);
    const { data: extrato, error } = await u.supabase
      .from("extratos")
      .insert({
        conta_id: e.contaId,
        nome_arquivo: e.nomeArquivo,
        conta_banco: e.contaBanco,
        inicio: e.inicio,
        fim: e.fim,
        saldo_centavos: e.saldo?.centavos ?? null,
        saldo_data: e.saldo?.data ?? null,
      })
      .select("id")
      .single<{ id: string }>();
    falhou(error);
    const chaves = chavesDoExtrato(e.itens);
    const linhas = e.itens.map((i, k) => ({
      extrato_id: extrato!.id,
      conta_id: e.contaId,
      data: i.data,
      valor_centavos: i.valorCentavos,
      descricao: i.descricao,
      chave: chaves[k],
    }));
    let novos = 0;
    for (const lote of lotes(linhas, 500)) {
      const { data, error: ei } = await u.supabase.from("extrato_itens").upsert(lote, { onConflict: "conta_id,chave", ignoreDuplicates: true }).select("id");
      if (ei) {
        // Sem meio extrato: os itens deste envio saem junto com ele.
        await u.supabase.from("extratos").delete().eq("id", extrato!.id);
        falhou(ei);
      }
      novos += data?.length ?? 0;
    }
    return { ok: true, novos, repetidos: linhas.length - novos };
  });
}

/** Remove um extrato enviado e os itens que vieram nele. Os lançamentos continuam. */
export async function excluirExtrato(id: string): Promise<R> {
  return editar(async (u) => {
    const { error } = await u.supabase.from("extratos").delete().eq("id", uuid.parse(id));
    falhou(error);
    return { ok: true };
  });
}

export async function conciliarPares(pares: { item: string; transacao: string }[]): Promise<R<{ ligados: number }>> {
  return editar(async (u) => {
    const lista = z
      .array(z.object({ item: uuid, transacao: uuid }))
      .min(1)
      .max(1000)
      .parse(pares);
    const { data, error } = await u.supabase.rpc("conciliar", { p_pares: lista });
    falhou(error);
    return { ok: true, ligados: Number(data) };
  });
}

/** Separa o item do lançamento, ou tira dos ignorados: ele volta para a lista. */
export async function reabrirItens(itens: string[]): Promise<R> {
  return editar(async (u) => {
    for (const lote of lotes(ids.parse(itens), 100)) {
      falhou((await u.supabase.from("extrato_itens").update({ transacao_id: null, ignorado: false }).in("id", lote)).error);
    }
    return { ok: true };
  });
}

export async function ignorarItem(id: string): Promise<R> {
  return editar(async (u) => {
    falhou((await u.supabase.from("extrato_itens").update({ ignorado: true }).eq("id", uuid.parse(id)).is("transacao_id", null)).error);
    return { ok: true };
  });
}

const esquemaLancar = z
  .array(
    z.object({
      itemId: uuid,
      tipo: z.enum(["entrada", "saida", "investimento", "transferencia"]),
      descricao: z.string().trim().min(1).max(120),
      categoriaId: uuid.nullable(),
      /** A que o site sugeriu: se a pessoa trocou, ele aprende. */
      sugeridaId: uuid.nullable(),
      outraContaId: uuid.nullable(),
    }),
  )
  .min(1)
  .max(1000);

/** Cria os lançamentos que faltavam, com a data e o valor do banco, já conferidos. */
export async function lancarDoExtrato(entrada: z.infer<typeof esquemaLancar>): Promise<R<{ ids: string[] }>> {
  return editar(async (u) => {
    const pedidos = esquemaLancar.parse(entrada);
    const itens = new Map<string, { id: string; conta_id: string; data: string; valor_centavos: number }>();
    for (const lote of lotes(pedidos, 100)) {
      const { data, error } = await u.supabase
        .from("extrato_itens")
        .select("id, conta_id, data, valor_centavos")
        .in(
          "id",
          lote.map((p) => p.itemId),
        )
        .is("transacao_id", null);
      falhou(error);
      data?.forEach((i) => itens.set(i.id, i));
    }
    const linhas = pedidos.map((p) => {
      const i = itens.get(p.itemId);
      if (!i) throw new ErroVisivel("Algum item já foi conferido. Atualize a página.");
      const valor = Number(i.valor_centavos);
      const entrou = valor > 0;
      if (p.tipo !== "transferencia" && (p.tipo === "entrada") !== entrou) throw new ErroVisivel(`“${p.descricao}” está com o tipo trocado.`);
      const transferencia = p.tipo === "transferencia";
      const outra = transferencia && p.outraContaId !== i.conta_id ? p.outraContaId : null;
      const contaId = transferencia && entrou ? outra : i.conta_id;
      return {
        id: randomUUID() as string,
        tipo: p.tipo,
        valor_centavos: Math.abs(valor),
        data: i.data,
        descricao: p.descricao,
        descricao_normalizada: normalizar(p.descricao),
        conta_id: contaId,
        conta_destino_id: transferencia ? (entrou ? i.conta_id : outra) : null,
        categoria_id: p.tipo === "saida" ? p.categoriaId : null,
        eh_pagamento_fatura: p.tipo === "saida" && ehPagamentoDeFatura(p.descricao),
        origem: "extrato",
        chave_dedup: chaveDuplicata({ data: i.data, valorCentavos: Math.abs(valor), descricao: p.descricao, contaId }),
      };
    });
    const { error } = await u.supabase.from("transacoes").insert(linhas);
    falhou(error);
    const { error: el } = await u.supabase.rpc("conciliar", { p_pares: pedidos.map((p, k) => ({ item: p.itemId, transacao: linhas[k].id })) });
    if (el) {
      // Não deixa lançamento solto: o que acabou de ser criado sai, e a pessoa tenta de novo.
      for (const lote of lotes(linhas, 100)) {
        await u.supabase
          .from("transacoes")
          .delete()
          .in(
            "id",
            lote.map((l) => l.id),
          );
      }
      falhou(el);
    }
    const regras = new Map(
      pedidos.flatMap((p) =>
        p.tipo === "saida" && p.categoriaId && p.categoriaId !== p.sugeridaId && normalizar(p.descricao)
          ? [[normalizar(p.descricao), p.categoriaId] as const]
          : [],
      ),
    );
    if (regras.size) {
      await u.supabase.from("regras_categorizacao").upsert(
        [...regras].map(([padrao, categoria_id]) => ({ usuario_id: u.id, padrao, categoria_id, atualizado_em: new Date().toISOString() })),
        { onConflict: "empresa_id,padrao" },
      );
    }
    return { ok: true, ids: linhas.map((l) => l.id) };
  });
}
