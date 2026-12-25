"use server";

import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { chaveDuplicata, capitalizar, normalizar } from "@/lib/financas/texto";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { MAX_PARCELAS, parcelar } from "@/lib/financas/parcelas";
import { foraDoNormal } from "@/lib/financas/comparativo";
import { ErroVisivel, erroDoBanco, mensagemSegura, registrarErro } from "@/lib/seguranca";
import { mesCurto } from "@/lib/financas/periodo";
import type { TipoPessoa } from "@/lib/tipos-app";
import { type Cliente, type DadosLancamento, type Resultado, esquemaLancamento, uuid, horaAgora, revalidar, dataISO } from "@/lib/acoes-comum";

async function resolverPessoa(supabase: Cliente, nome: string | null, tipo: TipoPessoa = "outro"): Promise<string | null> {
  if (!nome) return null;
  const norm = normalizar(nome);
  if (!norm) return null;
  const { data: existe } = await supabase.from("pessoas").select("id").eq("nome_normalizado", norm).maybeSingle();
  if (existe) return existe.id;
  const { data, error } = await supabase
    .from("pessoas")
    .insert({ nome: capitalizar(nome), nome_normalizado: norm, tipo })
    .select("id")
    .single();
  if (error) throw new ErroVisivel("Não foi possível salvar a pessoa.");
  return data.id;
}

async function contaPadrao(supabase: Cliente): Promise<string | null> {
  const { data } = await supabase.from("contas").select("id").eq("arquivada", false).order("criado_em").limit(1).maybeSingle();
  return data?.id ?? null;
}

async function nomeCategoria(supabase: Cliente, id: string | null) {
  if (!id) return null;
  const { data } = await supabase.from("categorias").select("nome").eq("id", id).maybeSingle();
  return data?.nome ?? null;
}

/** Descrição padrão quando o usuário não escreve nenhuma. */
function descricaoFinal(t: DadosLancamento, categoria: string | null): string {
  if (t.descricao) return t.descricao;
  if (t.pessoa) return capitalizar(t.pessoa);
  if (t.tipo === "investimento") return "Investimento";
  if (t.tipo === "transferencia") return "Transferência entre contas";
  return categoria ?? (t.tipo === "entrada" ? "Entrada" : "Gasto");
}

export async function montarLinha(supabase: Cliente, t: DadosLancamento) {
  const comCategoria = t.tipo === "saida" || t.tipo === "entrada";
  const categoria = comCategoria ? await nomeCategoria(supabase, t.categoriaId) : null;
  const descricao = descricaoFinal(t, categoria);
  const contaId = t.contaId ?? (await contaPadrao(supabase));
  const pessoaId = await resolverPessoa(
    supabase,
    t.tipo === "transferencia" ? null : t.pessoa,
    // Quem aparece numa conta com vencimento é fornecedor ou cliente; nos outros lançamentos, não dá para saber.
    t.vencimento && t.tipo === "saida" ? "fornecedor" : t.vencimento && t.tipo === "entrada" ? "cliente" : "outro",
  );
  return {
    linha: {
      tipo: t.tipo,
      valor_centavos: t.valorCentavos,
      data: t.data,
      descricao,
      descricao_normalizada: normalizar(descricao),
      conta_id: contaId,
      conta_destino_id: t.tipo === "transferencia" ? t.contaDestinoId : null,
      categoria_id: comCategoria ? t.categoriaId : null,
      pessoa_id: pessoaId,
      observacao: t.observacao || null,
      eh_pagamento_fatura: t.tipo === "saida" && t.ehPagamentoFatura,
      chave_dedup: chaveDuplicata({ data: t.data, valorCentavos: t.valorCentavos, descricao, contaId }),
      ...(t.status !== undefined && { status: t.status }),
      ...(t.prioridade !== undefined && { prioridade: t.prioridade }),
      ...(t.responsavelId !== undefined && { responsavel_id: t.responsavelId }),
      ...(t.vencimento !== undefined && { vencimento: t.vencimento }),
      ...(t.centroCustoId !== undefined && { centro_custo_id: t.centroCustoId }),
      ...(t.empreendimentoId !== undefined && { empreendimento_id: t.empreendimentoId }),
      ...(t.conferido !== undefined && { conferido: t.conferido }),
      ...(t.formaPagamento !== undefined && { forma_pagamento: t.tipo === "transferencia" ? null : t.formaPagamento }),
    },
    descricao,
  };
}

// ---------------------------------------------------------------- criar
/** O que este código de envio já gravou (o pedido chegou, mas a resposta se perdeu). */
async function jaSalvo(supabase: Cliente, envioId: string): Promise<{ ok: true; id: string; mensagem: string } | null> {
  const { data, error } = await supabase.from("transacoes").select("id, descricao").eq("envio_id", envioId).maybeSingle<{ id: string; descricao: string }>();
  if (error) throw error;
  return data && { ok: true, id: data.id, mensagem: `${data.descricao} já estava salvo` };
}

export async function criarLancamento(
  entrada: DadosLancamento & {
    confirmarDuplicata?: boolean;
    categoriaSugeridaId?: string | null;
    /** Compra parcelada: cria uma parcela por mês a partir da data (só gastos com data). */
    parcelas?: number;
    /** Código deste "Salvar": se o pedido chegar duas vezes, o banco aceita só a primeira. */
    envioId?: string;
    /** Empresa que estava aberta na tela: não grava na outra se a pessoa trocou nesse meio-tempo. */
    empresaId?: string;
  },
): Promise<Resultado<{ id: string; mensagem: string; ids?: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquemaLancamento.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const t = p.data;
  const envio = z.object({ envioId: uuid.optional(), empresaId: uuid.optional() }).safeParse(entrada);
  if (!envio.success) return { ok: false, erro: "Dados inválidos" };
  const { envioId, empresaId } = envio.data;
  const { supabase } = u;
  try {
    if (empresaId) {
      const { data: atual, error } = await supabase.rpc("empresa_atual");
      if (error) throw error;
      if (atual !== empresaId) return { ok: false, erro: "Este lançamento é de outra empresa. Volte para ela e tente de novo." };
    }
    if (envioId) {
      const salvo = await jaSalvo(supabase, envioId);
      if (salvo) return salvo;
    }
    const { linha, descricao } = await montarLinha(supabase, t);
    const n = t.tipo === "saida" && t.data && Number.isInteger(entrada.parcelas) && entrada.parcelas! > 1 ? Math.min(MAX_PARCELAS, entrada.parcelas!) : 1;
    const chaveParcela = (i: number) => `${linha.chave_dedup}|parcela|${i}/${n}`;
    if (!entrada.confirmarDuplicata) {
      const { data: igual, error } = await supabase
        .from("transacoes")
        .select("id")
        .eq("chave_dedup", n > 1 ? chaveParcela(1) : linha.chave_dedup)
        .neq("status", "cancelado")
        .limit(1);
      if (error) throw error; // sem conferir, não dá para dizer que não é repetido
      if (igual.length) {
        return { ok: false, duplicata: `Já existe "${descricao}" de ${formatarBRL(t.valorCentavos)} em ${formatarData(t.data)}.` };
      }
    }
    const hora = t.data === hojeISO() ? horaAgora() : null;
    if (n > 1) {
      // Uma linha por mês: "Celular (1/10)", "Celular (2/10)"… A observação guarda o total da compra.
      const partes = parcelar(t.valorCentavos, n, t.data!);
      const nota = `Compra parcelada: ${formatarBRL(t.valorCentavos)} em ${n}×`;
      const { data: criadas, error } = await supabase
        .from("transacoes")
        .insert(
          partes.map((p) => ({
            ...linha,
            valor_centavos: p.valorCentavos,
            data: p.data,
            // Cada parcela vence no seu mês.
            vencimento: linha.vencimento ? p.data : null,
            descricao: `${descricao} (${p.numero}/${n})`,
            observacao: linha.observacao ? `${linha.observacao} · ${nota}` : nota,
            chave_dedup: chaveParcela(p.numero),
            hora: p.numero === 1 ? hora : null,
            origem: "manual",
            envio_id: p.numero === 1 ? (envioId ?? null) : null,
          })),
        )
        .select("id, data")
        .order("data");
      if (envioId && error?.code === "23505") return (await jaSalvo(supabase, envioId)) ?? { ok: false, erro: "Não foi possível salvar. Tente de novo." };
      if (error || !criadas?.length) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar as parcelas. Tente de novo.") };
      revalidar();
      const ids = criadas.map((c) => c.id as string);
      const iguais = partes.every((p) => p.valorCentavos === partes[0].valorCentavos);
      return {
        ok: true,
        id: ids[0],
        ids,
        mensagem: `${descricao}: ${n}× de ${formatarBRL(partes.at(-1)!.valorCentavos)}${iguais ? "" : " (a 1ª com os centavos)"}, de ${mesCurto(partes[0].data.slice(0, 7))} ${partes[0].data.slice(0, 4)} a ${mesCurto(partes.at(-1)!.data.slice(0, 7))} ${partes.at(-1)!.data.slice(0, 4)}`,
      };
    }
    const { data, error } = await supabase
      .from("transacoes")
      .insert({ ...linha, hora, origem: "manual", envio_id: envioId ?? null })
      .select("id")
      .single();
    if (envioId && error?.code === "23505") return (await jaSalvo(supabase, envioId)) ?? { ok: false, erro: "Não foi possível salvar. Tente de novo." };
    if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar. Tente de novo.") };

    // Aprende: usuário trocou a categoria sugerida → próximas iguais já vêm certas.
    if (t.tipo === "saida" && t.categoriaId && entrada.categoriaSugeridaId !== t.categoriaId && linha.descricao_normalizada) {
      await supabase
        .from("regras_categorizacao")
        .upsert(
          { usuario_id: u.id, padrao: linha.descricao_normalizada, categoria_id: t.categoriaId, atualizado_em: new Date().toISOString() },
          { onConflict: "empresa_id,padrao" },
        );
    }
    revalidar();
    const sinal = t.tipo === "entrada" ? "+" : t.tipo === "saida" ? "−" : "";
    let mensagem = `${descricao} ${sinal}${formatarBRL(t.valorCentavos)} salvo`;
    // Gasto bem acima do que costuma ser nessa categoria (últimos 4 meses): avisa junto, sem travar nada.
    if (t.tipo === "saida" && t.categoriaId && t.data) {
      const desde = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
      const { data: hist } = await supabase
        .from("transacoes")
        .select("valor_centavos")
        .eq("categoria_id", t.categoriaId)
        .eq("tipo", "saida")
        .neq("status", "cancelado")
        .neq("id", data.id)
        .gte("data", desde)
        .limit(300);
      const mediana = foraDoNormal(
        t.valorCentavos,
        (hist ?? []).map((h) => Number(h.valor_centavos)),
      );
      if (mediana) {
        const cat = await nomeCategoria(supabase, t.categoriaId);
        mensagem += `. Bem acima do normal em ${cat ?? "esta categoria"}: costuma ser ${formatarBRL(mediana)}`;
      }
    }
    return { ok: true, id: data.id, mensagem };
  } catch (e) {
    return { ok: false, erro: mensagemSegura(e, "Não foi possível salvar. Tente de novo.") };
  }
}

// ---------------------------------------------------------------- editar
export async function atualizarLancamento(id: string, entrada: DadosLancamento): Promise<Resultado<{ anterior: DadosLancamento }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou." };
  const p = esquemaLancamento.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const { supabase } = u;
  const { data: antes } = await supabase
    .from("transacoes")
    .select(
      "tipo, valor_centavos, data, descricao, categoria_id, conta_id, conta_destino_id, observacao, eh_pagamento_fatura, status, prioridade, responsavel_id, vencimento, centro_custo_id, empreendimento_id, conferido, forma_pagamento, pessoa:pessoas(nome)",
    )
    .eq("id", uuid.parse(id))
    .single<{
      tipo: DadosLancamento["tipo"];
      valor_centavos: number;
      data: string | null;
      descricao: string;
      categoria_id: string | null;
      conta_id: string | null;
      conta_destino_id: string | null;
      observacao: string | null;
      eh_pagamento_fatura: boolean;
      status: NonNullable<DadosLancamento["status"]>;
      prioridade: NonNullable<DadosLancamento["prioridade"]>;
      responsavel_id: string | null;
      vencimento: string | null;
      centro_custo_id: string | null;
      empreendimento_id: string | null;
      conferido: boolean;
      forma_pagamento: DadosLancamento["formaPagamento"];
      pessoa: { nome: string } | null;
    }>();
  if (!antes) return { ok: false, erro: "Lançamento não encontrado." };
  try {
    const { linha } = await montarLinha(supabase, p.data);
    const { data: mudou, error } = await supabase.from("transacoes").update(linha).eq("id", id).select("id");
    if (error) return { ok: false, erro: "Não foi possível salvar a edição." };
    if (!mudou.length) return { ok: false, erro: "Nada foi salvo. Seu acesso pode ser só de consulta." };
    revalidar();
    return {
      ok: true,
      anterior: {
        tipo: antes.tipo,
        valorCentavos: Number(antes.valor_centavos),
        data: antes.data,
        descricao: antes.descricao,
        categoriaId: antes.categoria_id,
        pessoa: antes.pessoa?.nome ?? null,
        contaId: antes.conta_id,
        contaDestinoId: antes.conta_destino_id,
        observacao: antes.observacao,
        ehPagamentoFatura: antes.eh_pagamento_fatura,
        status: antes.status,
        prioridade: antes.prioridade,
        responsavelId: antes.responsavel_id,
        vencimento: antes.vencimento,
        centroCustoId: antes.centro_custo_id,
        empreendimentoId: antes.empreendimento_id,
        conferido: antes.conferido,
        formaPagamento: antes.forma_pagamento,
      },
    };
  } catch (e) {
    return { ok: false, erro: mensagemSegura(e, "Não foi possível salvar. Tente de novo.") };
  }
}

/** Quantas outras transações com a mesma descrição estão em outra categoria. */
export async function contarSemelhantes(id: string, categoriaId: string): Promise<{ total: number; descricao: string }> {
  const u = await usuarioAtual();
  if (!u) return { total: 0, descricao: "" };
  const { data: t } = await u.supabase.from("transacoes").select("descricao, descricao_normalizada").eq("id", uuid.parse(id)).single();
  if (!t) return { total: 0, descricao: "" };
  const { count } = await u.supabase
    .from("transacoes")
    .select("id", { count: "exact", head: true })
    .eq("tipo", "saida")
    .eq("descricao_normalizada", t.descricao_normalizada)
    .neq("status", "cancelado")
    .neq("id", id)
    .or(`categoria_id.is.null,categoria_id.neq.${uuid.parse(categoriaId)}`);
  return { total: count ?? 0, descricao: t.descricao };
}

/** Aplica a categoria a todas as transações com a mesma descrição e cria a regra. */
export async function aplicarCategoriaSemelhantes(id: string, categoriaId: string): Promise<{ ok: boolean; alteradas: number; regra: boolean }> {
  const falha = { ok: false, alteradas: 0, regra: false };
  const u = await usuarioAtual();
  const e = z.object({ id: uuid, categoriaId: uuid }).safeParse({ id, categoriaId });
  if (!u || !e.success) return falha;
  const { data: t } = await u.supabase.from("transacoes").select("descricao_normalizada").eq("id", id).maybeSingle();
  if (!t) return falha;
  // Os cancelados ficam como estão: não foram contados na pergunta.
  const { data, error } = await u.supabase
    .from("transacoes")
    .update({ categoria_id: categoriaId })
    .eq("tipo", "saida")
    .eq("descricao_normalizada", t.descricao_normalizada)
    .neq("status", "cancelado")
    .select("id");
  if (error || !data.length) {
    if (error) registrarErro("categoria nas semelhantes", error);
    return falha;
  }
  const { error: semRegra } = await u.supabase
    .from("regras_categorizacao")
    .upsert(
      { usuario_id: u.id, padrao: t.descricao_normalizada, categoria_id: categoriaId, atualizado_em: new Date().toISOString() },
      { onConflict: "empresa_id,padrao" },
    );
  if (semRegra) registrarErro("regra de categoria", semRegra);
  revalidar();
  return { ok: true, alteradas: data.length, regra: !semRegra };
}

// ---------------------------------------------------------------- cancelar / desfazer
const COLUNAS_COPIAVEIS =
  "id, tipo, valor_centavos, data, hora, descricao, descricao_normalizada, conta_id, conta_destino_id, categoria_id, pessoa_id, forma_pagamento, origem, importacao_id, reembolso_de_id, eh_pagamento_fatura, recorrencia_id, chave_dedup, confianca, observacao, criado_em, status, prioridade, responsavel_id, vencimento, centro_custo_id, empreendimento_id";

/**
 * Cancela em vez de apagar: o lançamento sai dos totais e continua no histórico.
 * Se estava ligado ao extrato, o item do banco volta para as pendências.
 */
export async function cancelarLancamentos(ids: string[]): Promise<{ ok: boolean; ids: string[] }> {
  const u = await usuarioAtual();
  const lista = z.array(uuid).min(1).max(1000).safeParse(ids);
  if (!u || !lista.success) return { ok: false, ids: [] };
  const feitos: string[] = [];
  // Em lotes: o endereço da chamada tem limite de tamanho.
  for (let i = 0; i < lista.data.length; i += 150) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .update({ status: "cancelado" })
      .in("id", lista.data.slice(i, i + 150))
      .neq("status", "cancelado")
      .select("id");
    if (error) break;
    feitos.push(...data.map((t) => t.id as string));
  }
  revalidar();
  return { ok: feitos.length > 0, ids: feitos };
}

/** Desfaz o cancelamento: cada um volta à situação que tinha. */
export async function reabrirLancamentos(ids: string[]): Promise<{ ok: boolean }> {
  const u = await usuarioAtual();
  const lista = z.array(uuid).min(1).max(1000).safeParse(ids);
  if (!u || !lista.success) return { ok: false };
  const { data, error } = await u.supabase.rpc("reabrir_lancamentos", { p_ids: lista.data });
  revalidar();
  return { ok: !error && Number(data) > 0 };
}

export async function duplicarLancamento(id: string): Promise<Resultado<{ id: string }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou." };
  const { data: t } = await u.supabase.from("transacoes").select(COLUNAS_COPIAVEIS).eq("id", uuid.parse(id)).single();
  if (!t) return { ok: false, erro: "Lançamento não encontrado." };
  const hoje = hojeISO();
  const { id: _id, criado_em: _c, importacao_id: _i, ...resto } = t as Record<string, unknown>;
  void _id;
  void _c;
  void _i;
  const nova = {
    ...resto,
    data: hoje,
    hora: horaAgora(),
    origem: "manual",
    ...(t.status === "cancelado" && { status: "pendente" }),
    chave_dedup: chaveDuplicata({ data: hoje, valorCentavos: Number(t.valor_centavos), descricao: String(t.descricao), contaId: t.conta_id as string | null }),
  };
  const { data, error } = await u.supabase.from("transacoes").insert(nova).select("id").single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível duplicar.") };
  revalidar();
  return { ok: true, id: data.id };
}

/** Muda a categoria dos gastos escolhidos. `alteradas` é o que mudou de verdade, mesmo quando para no meio. */
export async function alterarCategoriaEmMassa(ids: string[], categoriaId: string): Promise<{ ok: boolean; alteradas: number }> {
  const u = await usuarioAtual();
  const e = z.object({ ids: z.array(uuid).min(1).max(1000), categoriaId: uuid }).safeParse({ ids, categoriaId });
  if (!u || !e.success) return { ok: false, alteradas: 0 };
  let alteradas = 0;
  let falhou = false;
  // Em lotes: o endereço da chamada tem limite de tamanho.
  for (let i = 0; i < ids.length && !falhou; i += 150) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .update({ categoria_id: categoriaId })
      .in("id", ids.slice(i, i + 150))
      .eq("tipo", "saida")
      .select("id");
    if (error) registrarErro("categoria em massa", error);
    falhou = !!error;
    alteradas += data?.length ?? 0;
  }
  revalidar();
  return { ok: !falhou && alteradas > 0, alteradas };
}

/** Define a data de um lançamento. null devolve para "Na espera" (fora dos totais). */
export async function definirData(id: string, data: string | null) {
  const u = await usuarioAtual();
  if (!u) return { ok: false };
  const d = data === null ? null : dataISO.parse(data);
  const { data: t } = await u.supabase.from("transacoes").select("valor_centavos, descricao, conta_id").eq("id", uuid.parse(id)).single();
  if (!t) return { ok: false };
  await u.supabase
    .from("transacoes")
    .update({ data: d, chave_dedup: chaveDuplicata({ data: d, valorCentavos: Number(t.valor_centavos), descricao: t.descricao, contaId: t.conta_id }) })
    .eq("id", id);
  revalidar();
  return { ok: true };
}

// ---------------------------------------------------------------- busca (⌘K)
export interface ResultadoBusca {
  id: string;
  descricao: string;
  data: string | null;
  valorCentavos: number;
  tipo: DadosLancamento["tipo"];
  categoria: string | null;
}

export async function buscarLancamentos(q: string): Promise<ResultadoBusca[]> {
  const u = await usuarioAtual();
  const termo = normalizar(q).slice(0, 60);
  if (!u || termo.length < 2) return [];
  const { data } = await u.supabase
    .from("transacoes")
    .select("id, descricao, data, valor_centavos, tipo, categoria:categorias(nome)")
    .ilike("descricao_normalizada", `%${termo.replace(/[%_]/g, "")}%`)
    .neq("status", "cancelado")
    .order("data", { ascending: false, nullsFirst: true })
    .limit(12)
    .returns<
      { id: string; descricao: string; data: string | null; valor_centavos: number; tipo: DadosLancamento["tipo"]; categoria: { nome: string } | null }[]
    >();
  return (data ?? []).map((t) => ({
    id: t.id,
    descricao: t.descricao,
    data: t.data,
    valorCentavos: Number(t.valor_centavos),
    tipo: t.tipo,
    categoria: t.categoria?.nome ?? null,
  }));
}
