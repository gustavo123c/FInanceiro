"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroDoBanco, registrarErro } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import { padronizarCategoria } from "@/lib/financas/categorias";
import { capitalizar, chaveDuplicata, normalizar } from "@/lib/financas/texto";
import { FORMAS_PAGAMENTO, type FormaPagamento } from "@/lib/financas/tipos";
import { contaPadrao } from "@/lib/lancamentos/servico";
import { MAX_LINHAS, porTamanho, TAMANHO_LOTE } from "@/lib/importar-lotes";

const item = z.object({
  data: z.iso.date().nullable(),
  descricao: z.string().trim().min(1).max(120),
  valorCentavos: z.number().int().positive().max(100_000_000_00),
  tipo: z.enum(["entrada", "saida", "investimento", "transferencia"]),
  categoria: z.string().trim().max(60).nullable(),
  pessoa: z.string().trim().max(60).nullable(),
  // Com valor padrão: uma página aberta antes desta versão ainda não manda estes dois.
  formaPagamento: z
    .enum(Object.keys(FORMAS_PAGAMENTO) as [FormaPagamento, ...FormaPagamento[]])
    .nullable()
    .default(null),
  observacao: z.string().trim().max(500).nullable().default(null),
  ehPagamentoFatura: z.boolean(),
});

export type ItemParaSalvar = z.infer<typeof item>;

type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

/** Devolve os índices dos itens que já existem no banco (mesma data, valor, descrição e conta). null: não deu para conferir. */
export async function verificarDuplicatas(itens: { data: string | null; valorCentavos: number; descricao: string }[]): Promise<number[] | null> {
  const u = await usuarioAtual();
  if (!u) return null;
  const contaId = await contaPadrao(u.supabase);
  const chaves = itens.map((i) => chaveDuplicata({ ...i, contaId }));
  const existentes = new Set<string>();
  const grupos = porTamanho([...new Set(chaves)]);
  // Cinco consultas de cada vez: rápido sem ocupar o banco inteiro.
  for (let i = 0; i < grupos.length; i += 5) {
    const respostas = await Promise.all(
      grupos.slice(i, i + 5).map((g) => u.supabase.from("transacoes").select("chave_dedup").in("chave_dedup", g).neq("status", "cancelado")),
    );
    for (const { data, error } of respostas) {
      if (error) {
        registrarErro("conferir duplicatas", error);
        return null;
      }
      data.forEach((d) => existentes.add(d.chave_dedup));
    }
  }
  return chaves.flatMap((c, i) => (existentes.has(c) ? [i] : []));
}

export type ResultadoImportacao = { ok: true } | { ok: false; erro: string };

const lote = z.object({
  /** Os dois códigos nascem no navegador: repetir o pedido não cria outra importação nem grava o lote de novo. */
  importacaoId: z.uuid(),
  loteId: z.uuid(),
  primeiro: z.boolean(),
  ultimo: z.boolean(),
  nomeArquivo: z.string().max(200),
  totalLido: z.number().int().min(0).max(MAX_LINHAS),
  itens: z.array(item).min(1).max(TAMANHO_LOTE),
});

/** Grava uma parte da planilha. Cada parte entra inteira ou não entra. */
export async function importarLote(entrada: z.infer<typeof lote>): Promise<ResultadoImportacao> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const parse = lote.safeParse(entrada);
  if (!parse.success) return { ok: false, erro: "Algum item está incompleto. Confira valor e descrição." };
  const { itens, nomeArquivo, totalLido, importacaoId, loteId, primeiro, ultimo } = parse.data;
  const { supabase } = u;

  const { data: salvo, error: es } = await supabase.from("transacoes").select("id").eq("envio_id", loteId).maybeSingle();
  if (es) return { ok: false, erro: erroDoBanco(es, "Não foi possível conferir o que já foi salvo. Tente de novo.") };
  if (!salvo) {
    const falha = await gravarLote(supabase, { itens, nomeArquivo, totalLido, importacaoId, loteId, primeiro });
    if (falha) return { ok: false, erro: falha };
  }
  if (ultimo) {
    const { count } = await supabase
      .from("transacoes")
      .select("id", { count: "exact", head: true })
      .eq("importacao_id", importacaoId)
      .neq("status", "cancelado");
    // Os lançamentos já entraram; a marca na importação é só registro.
    const { error } = await supabase
      .from("importacoes")
      .update({ status: "concluido", itens_salvos: count ?? 0 })
      .eq("id", importacaoId);
    if (error) registrarErro("marcar importação concluída", error);
    revalidatePath("/", "layout");
  }
  return { ok: true };
}

/** Procura em grupos: a lista de nomes vai no endereço do pedido e não pode crescer sem limite. */
async function pessoasPorNome(supabase: Cliente, nomes: string[]) {
  const mapa = new Map<string, string>();
  for (const grupo of porTamanho(nomes)) {
    const { data, error } = await supabase.from("pessoas").select("id, nome_normalizado").in("nome_normalizado", grupo);
    if (error) throw error;
    data.forEach((p) => mapa.set(p.nome_normalizado, p.id));
  }
  return mapa;
}

const REPETIDO = "23505";

/** Devolve a mensagem de erro, ou null quando gravou. */
async function gravarLote(
  supabase: Cliente,
  {
    itens,
    nomeArquivo,
    totalLido,
    importacaoId,
    loteId,
    primeiro,
  }: Pick<z.infer<typeof lote>, "itens" | "nomeArquivo" | "totalLido" | "importacaoId" | "loteId" | "primeiro">,
): Promise<string | null> {
  // Categorias: padroniza para as existentes e cria só as realmente novas.
  const { data: cats, error: ec } = await supabase.from("categorias").select("id, nome");
  if (ec) return erroDoBanco(ec, "Não foi possível ler as categorias. Tente de novo.");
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
    if (error) return "Não foi possível criar as categorias novas.";
    criadas.forEach((c) => catPorNome.set(c.nome, c.id));
  }

  // Pessoas
  const novasPessoas = new Map<string, string>(); // normalizado → nome
  for (const i of itens) {
    const n = i.pessoa && normalizar(i.pessoa);
    if (n) novasPessoas.set(n, capitalizar(i.pessoa!));
  }
  let pessoaPorNorm: Map<string, string>;
  try {
    pessoaPorNorm = await pessoasPorNome(supabase, [...novasPessoas.keys()]);
  } catch (e) {
    registrarErro("ler pessoas da importação", e);
    return "Não foi possível ler as pessoas. Tente de novo.";
  }
  pessoaPorNorm.forEach((_, n) => novasPessoas.delete(n));
  if (novasPessoas.size) {
    const { data: criadas, error } = await supabase
      .from("pessoas")
      .insert([...novasPessoas.entries()].map(([norm, nome]) => ({ nome, nome_normalizado: norm })))
      .select("id, nome_normalizado");
    if (error) return "Não foi possível salvar as pessoas.";
    criadas.forEach((p) => pessoaPorNorm.set(p.nome_normalizado, p.id));
  }

  const contaId = await contaPadrao(supabase);
  if (primeiro) {
    const { error } = await supabase
      .from("importacoes")
      .insert({ id: importacaoId, tipo: "planilha", nome_arquivo: nomeArquivo, status: "processando", itens_extraidos: totalLido });
    // Já existe: é a segunda tentativa do mesmo pedido.
    if (error && error.code !== REPETIDO) return erroDoBanco(error, "Não foi possível registrar a importação.");
  }

  const linhas = itens.map((i, k) => ({
    tipo: i.tipo,
    valor_centavos: i.valorCentavos,
    data: i.data,
    descricao: i.descricao,
    descricao_normalizada: normalizar(i.descricao),
    conta_id: contaId,
    categoria_id: catsDosItens[k] ? (catPorNome.get(catsDosItens[k]!) ?? null) : null,
    pessoa_id: i.pessoa ? (pessoaPorNorm.get(normalizar(i.pessoa)) ?? null) : null,
    forma_pagamento: i.tipo === "transferencia" ? null : i.formaPagamento,
    observacao: i.observacao || null,
    eh_pagamento_fatura: i.tipo === "saida" && i.ehPagamentoFatura,
    origem: "planilha",
    importacao_id: importacaoId,
    // O código do lote fica na primeira linha dele; o lote entra inteiro ou não entra.
    envio_id: k === 0 ? loteId : null,
    chave_dedup: chaveDuplicata({ data: i.data, valorCentavos: i.valorCentavos, descricao: i.descricao, contaId }),
  }));
  const { error: et } = await supabase.from("transacoes").insert(linhas);
  // O mesmo lote chegou duas vezes ao mesmo tempo: o outro pedido já gravou.
  if (!et || (et.code === REPETIDO && et.message.includes("transacoes_envio_unico"))) return null;
  if (primeiro) await supabase.from("importacoes").update({ status: "erro", erro: "falha ao salvar" }).eq("id", importacaoId);
  registrarErro("gravar lote da importação", et);
  return erroDoBanco(et, "Não foi possível salvar os lançamentos.");
}

const LOTE_DESFAZER = 150;

/** Cancela o que veio da importação, até 2.000 por pedido: `faltam` diz se é preciso chamar de novo. */
export async function desfazerImportacao(importacaoId: string): Promise<{ ok: true; faltam: boolean } | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const id = z.uuid().safeParse(importacaoId);
  if (!id.success) return { ok: false, erro: "Importação não encontrada." };
  const falhou = (e: unknown) => {
    registrarErro("desfazer importação", e);
    return { ok: false as const, erro: "Não foi possível desfazer tudo. Tente de novo." };
  };
  for (let k = 0; k < 10; k++) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .select("id")
      .eq("importacao_id", id.data)
      .neq("status", "cancelado")
      .order("id")
      .limit(LOTE_DESFAZER);
    if (error) return falhou(error);
    if (data.length) {
      const ids = data.map((t) => t.id);
      const { data: mudou, error: e2 } = await u.supabase.from("transacoes").update({ status: "cancelado" }).in("id", ids).select("id");
      // Nada mudou: sem permissão. Sem esta conferência, o pedido se repetiria para sempre.
      if (e2 || !mudou.length) return falhou(e2 ?? "nenhum lançamento mudou");
    }
    if (data.length < LOTE_DESFAZER) {
      // Daqui em diante os lançamentos já saíram; a marca na importação é só registro.
      const { error: semMarca } = await u.supabase.from("importacoes").update({ status: "desfeito", itens_salvos: 0 }).eq("id", id.data);
      if (semMarca) registrarErro("marcar importação desfeita", semMarca);
      revalidatePath("/", "layout");
      return { ok: true, faltam: false };
    }
  }
  return { ok: true, faltam: true };
}
