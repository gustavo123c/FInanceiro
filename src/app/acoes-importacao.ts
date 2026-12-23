"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroDoBanco, registrarErro } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import { padronizarCategoria } from "@/lib/financas/categorias";
import { capitalizar, chaveDuplicata, normalizar } from "@/lib/financas/texto";

const item = z.object({
  data: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  descricao: z.string().trim().min(1).max(120),
  valorCentavos: z.number().int().positive().max(100_000_000_00),
  tipo: z.enum(["entrada", "saida", "investimento", "transferencia"]),
  categoria: z.string().trim().max(60).nullable(),
  pessoa: z.string().trim().max(60).nullable(),
  ehPagamentoFatura: z.boolean(),
});

export type ItemParaSalvar = z.infer<typeof item>;

async function contaPrincipal(supabase: NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"]) {
  const { data } = await supabase.from("contas").select("id").eq("arquivada", false).order("criado_em").limit(1).maybeSingle();
  return data?.id ?? null;
}

/** Devolve os índices dos itens que já existem no banco (mesma data, valor, descrição e conta). null: não deu para conferir. */
export async function verificarDuplicatas(itens: { data: string | null; valorCentavos: number; descricao: string }[]): Promise<number[] | null> {
  const u = await usuarioAtual();
  if (!u) return null;
  const contaId = await contaPrincipal(u.supabase);
  const chaves = itens.map((i) => chaveDuplicata({ ...i, contaId }));
  const existentes = new Set<string>();
  const unicas = [...new Set(chaves)];
  for (let i = 0; i < unicas.length; i += 150) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .select("chave_dedup")
      .in("chave_dedup", unicas.slice(i, i + 150))
      .neq("status", "cancelado");
    if (error) {
      registrarErro("conferir duplicatas", error);
      return null;
    }
    data.forEach((d) => existentes.add(d.chave_dedup));
  }
  return chaves.flatMap((c, i) => (existentes.has(c) ? [i] : []));
}

export type ResultadoImportacao = { ok: true; importacaoId: string; salvos: number } | { ok: false; erro: string };

export async function importarPlanilha(entrada: { nomeArquivo: string; totalLido: number; itens: ItemParaSalvar[] }): Promise<ResultadoImportacao> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const parse = z.object({ nomeArquivo: z.string().max(200), totalLido: z.number().int().min(0), itens: z.array(item).min(1).max(5000) }).safeParse(entrada);
  if (!parse.success) return { ok: false, erro: "Algum item está incompleto. Confira valor e descrição." };
  const { itens, nomeArquivo, totalLido } = parse.data;
  const { supabase } = u;

  // Categorias: padroniza para as existentes e cria só as realmente novas.
  const { data: cats } = await supabase.from("categorias").select("id, nome");
  const catPorNome = new Map((cats ?? []).map((c) => [c.nome, c.id]));
  const nomesCats = [...catPorNome.keys()];
  const novasCats = new Map<string, string>(); // normalizado → nome
  const nomeCategoria = (n: string | null) => {
    if (!n) return null;
    const p = padronizarCategoria(n, nomesCats);
    if (p) return p;
    const nome = capitalizar(n);
    novasCats.set(normalizar(nome), nome);
    return nome;
  };
  const catsDosItens = itens.map((i) => (i.tipo === "saida" ? nomeCategoria(i.categoria) : null));
  if (novasCats.size) {
    const { data: criadas, error } = await supabase
      .from("categorias")
      .insert([...novasCats.entries()].map(([norm, nome]) => ({ nome, nome_normalizado: norm, ordem: 50 })))
      .select("id, nome");
    if (error) return { ok: false, erro: "Não foi possível criar as categorias novas." };
    criadas.forEach((c) => catPorNome.set(c.nome, c.id));
  }

  // Pessoas
  const { data: pessoasExist } = await supabase.from("pessoas").select("id, nome_normalizado");
  const pessoaPorNorm = new Map((pessoasExist ?? []).map((p) => [p.nome_normalizado, p.id]));
  const novasPessoas = new Map<string, string>();
  for (const i of itens) {
    if (!i.pessoa) continue;
    const n = normalizar(i.pessoa);
    if (n && !pessoaPorNorm.has(n)) novasPessoas.set(n, capitalizar(i.pessoa));
  }
  if (novasPessoas.size) {
    const { data: criadas, error } = await supabase
      .from("pessoas")
      .insert([...novasPessoas.entries()].map(([norm, nome]) => ({ nome, nome_normalizado: norm })))
      .select("id, nome_normalizado");
    if (error) return { ok: false, erro: "Não foi possível salvar as pessoas." };
    criadas.forEach((p) => pessoaPorNorm.set(p.nome_normalizado, p.id));
  }

  const contaId = await contaPrincipal(supabase);
  const { data: imp, error: ei } = await supabase
    .from("importacoes")
    .insert({ tipo: "planilha", nome_arquivo: nomeArquivo, status: "processando", itens_extraidos: totalLido })
    .select("id")
    .single();
  if (ei) return { ok: false, erro: "Não foi possível registrar a importação." };

  const linhas = itens.map((i, k) => ({
    tipo: i.tipo,
    valor_centavos: i.valorCentavos,
    data: i.data,
    descricao: i.descricao,
    descricao_normalizada: normalizar(i.descricao),
    conta_id: contaId,
    categoria_id: catsDosItens[k] ? (catPorNome.get(catsDosItens[k]!) ?? null) : null,
    pessoa_id: i.pessoa ? (pessoaPorNorm.get(normalizar(i.pessoa)) ?? null) : null,
    eh_pagamento_fatura: i.tipo === "saida" && i.ehPagamentoFatura,
    origem: "planilha",
    importacao_id: imp.id,
    chave_dedup: chaveDuplicata({ data: i.data, valorCentavos: i.valorCentavos, descricao: i.descricao, contaId }),
  }));
  const { error: et } = await supabase.from("transacoes").insert(linhas);
  if (et) {
    await supabase.from("importacoes").update({ status: "erro", erro: "falha ao salvar" }).eq("id", imp.id);
    return { ok: false, erro: erroDoBanco(et, "Não foi possível salvar os lançamentos. Nada foi gravado.") };
  }
  await supabase.from("importacoes").update({ status: "concluido", itens_salvos: linhas.length }).eq("id", imp.id);
  revalidatePath("/", "layout");
  return { ok: true, importacaoId: imp.id, salvos: linhas.length };
}

/** Cancela tudo o que veio da importação. */
export async function desfazerImportacao(importacaoId: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const id = z.uuid().safeParse(importacaoId);
  if (!id.success) return { ok: false, erro: "Importação não encontrada." };
  const { error } = await u.supabase.from("transacoes").update({ status: "cancelado" }).eq("importacao_id", id.data).neq("status", "cancelado");
  if (error) {
    registrarErro("desfazer importação", error);
    return { ok: false, erro: "Não foi possível desfazer. Os lançamentos continuam aqui: tente de novo." };
  }
  // Daqui em diante os lançamentos já saíram; a marca na importação é só registro.
  const { error: semMarca } = await u.supabase.from("importacoes").update({ status: "desfeito", itens_salvos: 0 }).eq("id", id.data);
  if (semMarca) registrarErro("marcar importação desfeita", semMarca);
  revalidatePath("/", "layout");
  return { ok: true };
}
