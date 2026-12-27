"use server";

import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { chaveDuplicata, normalizar } from "@/lib/financas/texto";
import { lerProcura, nomesQueCasam } from "@/lib/financas/busca";
import { fimDoMes, formatarData, hojeISO, inicioDoMes } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { dizerVencimento } from "@/lib/financas/frase";
import { foraDoNormal } from "@/lib/financas/comparativo";
import { avisoDoLimite } from "@/lib/financas/limite";
import { cofrinhoNoTexto } from "@/lib/financas/cofrinhos";
import { CATEGORIA_CARTAO } from "@/lib/financas/categorias";
import { erroDoBanco, mensagemSegura, registrarErro } from "@/lib/seguranca";
import { mesCurto } from "@/lib/financas/periodo";
import type { FormaPagamento } from "@/lib/financas/tipos";
import { FORMAS, linhasDoEnvio, numeroDeParcelas } from "@/lib/lancamentos/regras";
import { aprenderCategorias, montarLinha, nomeDaCategoria } from "@/lib/lancamentos/servico";
import { type Cliente, type DadosLancamento, type Resultado, esquemaLancamento, uuid, horaAgora, revalidar } from "@/lib/acoes-comum";

// ---------------------------------------------------------------- criar
/** O que este código de envio já gravou (o pedido chegou, mas a resposta se perdeu). */
async function jaSalvo(supabase: Cliente, envioId: string): Promise<{ ok: true; id: string; mensagem: string } | null> {
  const { data, error } = await supabase.from("transacoes").select("id, descricao").eq("envio_id", envioId).maybeSingle<{ id: string; descricao: string }>();
  if (error) throw error;
  return data && { ok: true, id: data.id, mensagem: `${data.descricao} já estava salvo` };
}

async function cofrinhoCitado(supabase: Cliente, texto: string) {
  const { data } = await supabase.from("cofrinhos").select("id, nome").eq("arquivado", false).returns<{ id: string; nome: string }[]>();
  return cofrinhoNoTexto(texto, data ?? []);
}

/** O aviso do limite da categoria, com o que já foi gasto nela no mês do lançamento. */
async function limiteAoLancar(
  supabase: Cliente,
  t: { id: string; categoriaId: string; data: string; gasto: number; ehFatura: boolean },
): Promise<string | null> {
  if (t.ehFatura || t.data.slice(0, 7) !== hojeISO().slice(0, 7)) return null;
  const { data: metas } = await supabase
    .from("metas")
    .select("valor_centavos")
    .eq("tipo", "limite_categoria")
    .eq("categoria_id", t.categoriaId)
    .order("valor_centavos")
    .limit(1)
    .returns<{ valor_centavos: number }[]>();
  if (!metas?.length) return null;
  const { data: doMes, error } = await supabase
    .from("transacoes")
    .select("valor_centavos")
    .eq("tipo", "saida")
    .eq("categoria_id", t.categoriaId)
    .neq("status", "cancelado")
    .eq("eh_pagamento_fatura", false)
    .neq("id", t.id)
    .gte("data", inicioDoMes(t.data))
    .lte("data", fimDoMes(t.data))
    .returns<{ valor_centavos: number }[]>();
  if (error || !doMes) return null;
  return avisoDoLimite({
    categoria: (await nomeDaCategoria(supabase, t.categoriaId)) ?? "esta categoria",
    limite: Number(metas[0].valor_centavos),
    antes: doMes.reduce((s, x) => s + Number(x.valor_centavos), 0),
    gasto: t.gasto,
  });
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
    const linha = await montarLinha(supabase, t);
    const { descricao } = linha;
    const n = numeroDeParcelas(t, entrada.parcelas);
    const linhas = linhasDoEnvio(linha, n, { envioId: envioId ?? null, hora: t.data === hojeISO() ? horaAgora() : null });
    if (!entrada.confirmarDuplicata) {
      const { data: igual, error } = await supabase
        .from("transacoes")
        .select("id")
        .eq("chave_dedup", linhas[0].chave_dedup)
        .neq("status", "cancelado")
        .limit(1);
      if (error) throw error; // sem conferir, não dá para dizer que não é repetido
      if (igual.length) {
        return { ok: false, duplicata: `Já existe "${descricao}" de ${formatarBRL(t.valorCentavos)} em ${formatarData(t.data)}.` };
      }
    }
    // "Guardei 50 pra viagem" vai para o cofrinho Viagem.
    const cofrinho = t.tipo === "investimento" ? await cofrinhoCitado(supabase, `${descricao} ${t.pessoa ?? ""}`) : null;
    const { data: criadas, error } = await supabase
      .from("transacoes")
      .insert(linhas.map((l) => ({ ...l, origem: "manual", ...(cofrinho && { cofrinho_id: cofrinho.id }) })))
      .select("id, data")
      .order("data")
      .returns<{ id: string; data: string | null }[]>();
    if (envioId && error?.code === "23505") return (await jaSalvo(supabase, envioId)) ?? { ok: false, erro: "Não foi possível salvar. Tente de novo." };
    if (error || !criadas?.length) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar. Tente de novo.") };
    const id = criadas[0].id;
    if (n > 1) {
      revalidar();
      const [primeira, ultima] = [linhas[0], linhas.at(-1)!];
      const iguais = primeira.valor_centavos === ultima.valor_centavos;
      const mes = (d: string | null) => `${mesCurto(d!.slice(0, 7))} ${d!.slice(0, 4)}`;
      return {
        ok: true,
        id,
        ids: criadas.map((c) => c.id),
        mensagem: `${descricao}: ${n}× de ${formatarBRL(ultima.valor_centavos)}${iguais ? "" : " (a 1ª com os centavos)"}, de ${mes(primeira.data)} a ${mes(ultima.data)}`,
      };
    }

    // Aprende: usuário trocou a categoria sugerida → próximas iguais já vêm certas.
    if (t.tipo === "saida" && t.categoriaId && entrada.categoriaSugeridaId !== t.categoriaId) {
      await aprenderCategorias(supabase, u.id, [[linha.descricao_normalizada, t.categoriaId]]);
    }
    revalidar();
    const sinal = t.tipo === "entrada" ? "+" : t.tipo === "saida" ? "−" : "";
    // Conta em aberto ainda não saiu nem entrou: a mensagem diz quando vence.
    const emAberto = !!t.vencimento && !!t.status && t.status !== "pago" && (t.tipo === "saida" || t.tipo === "entrada");
    // "Ontem", no dia 1º, cai no mês anterior e some da lista que está na tela: a mensagem diz onde ficou.
    const emOutroMes = !!t.data && t.data.slice(0, 7) !== hojeISO().slice(0, 7);
    let mensagem = emAberto
      ? `${descricao} ${formatarBRL(t.valorCentavos)} salvo em aberto, ${dizerVencimento(t.tipo, t.vencimento!, hojeISO())}`
      : `${descricao} ${sinal}${formatarBRL(t.valorCentavos)} salvo${emOutroMes ? ` em ${formatarData(t.data)}` : ""}`;
    if (cofrinho) mensagem += ` no cofrinho ${cofrinho.nome}`;
    // Gasto bem acima do que costuma ser nessa categoria (últimos 4 meses): avisa junto, sem travar nada.
    if (t.tipo === "saida" && t.categoriaId && t.data) {
      const desde = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
      const { data: hist } = await supabase
        .from("transacoes")
        .select("valor_centavos, descricao_normalizada")
        .eq("categoria_id", t.categoriaId)
        .eq("tipo", "saida")
        .neq("status", "cancelado")
        .neq("id", id)
        .gte("data", desde)
        .limit(300);
      const mediana = foraDoNormal(
        t.valorCentavos,
        (hist ?? []).map((h) => Number(h.valor_centavos)),
        (hist ?? []).filter((h) => h.descricao_normalizada === normalizar(descricao)).map((h) => Number(h.valor_centavos)),
      );
      const limite = await limiteAoLancar(supabase, { id, categoriaId: t.categoriaId, data: t.data, gasto: t.valorCentavos, ehFatura: t.ehPagamentoFatura });
      if (limite) mensagem += `. ${limite}`;
      else if (mediana) {
        const cat = await nomeDaCategoria(supabase, t.categoriaId);
        mensagem += `. Bem acima do normal em ${cat ?? "esta categoria"}: costuma ser ${formatarBRL(mediana)}`;
      }
    }
    return { ok: true, id, mensagem };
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
    const linha = await montarLinha(supabase, p.data);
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

/** Fora da categoria do cartão não há fatura: sem tirar a marca, o gasto sumiria das somas de quem conta por compra. */
async function mudancaDeCategoria(supabase: Cliente, categoriaId: string) {
  const fatura = (await nomeDaCategoria(supabase, categoriaId)) === CATEGORIA_CARTAO;
  return { categoria_id: categoriaId, ...(!fatura && { eh_pagamento_fatura: false }) };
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
    .update(await mudancaDeCategoria(u.supabase, categoriaId))
    .eq("tipo", "saida")
    .eq("descricao_normalizada", t.descricao_normalizada)
    .neq("status", "cancelado")
    .select("id");
  if (error || !data.length) {
    if (error) registrarErro("categoria nas semelhantes", error);
    return falha;
  }
  const regra = await aprenderCategorias(u.supabase, u.id, [[t.descricao_normalizada, categoriaId]]);
  revalidar();
  return { ok: true, alteradas: data.length, regra };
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
  const mudanca = await mudancaDeCategoria(u.supabase, categoriaId);
  let alteradas = 0;
  let falhou = false;
  // Em lotes: o endereço da chamada tem limite de tamanho.
  for (let i = 0; i < ids.length && !falhou; i += 150) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .update(mudanca)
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

/** Diz como os lançamentos escolhidos foram pagos. Transferência não tem forma de pagamento. */
export async function mudarFormaEmMassa(ids: string[], forma: FormaPagamento | null): Promise<{ ok: true; alteradas: number } | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const e = z.object({ ids: z.array(uuid).min(1).max(1000), forma: z.enum(FORMAS).nullable() }).safeParse({ ids, forma });
  if (!e.success) return { ok: false, erro: "Dados inválidos" };
  let alteradas = 0;
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .update({ forma_pagamento: e.data.forma })
      .in("id", e.data.ids.slice(i, i + 150))
      .neq("tipo", "transferencia")
      .select("id");
    if (error) {
      registrarErro("forma de pagamento em massa", error);
      break;
    }
    alteradas += data.length;
  }
  revalidar();
  return alteradas ? { ok: true, alteradas } : { ok: false, erro: "Nada mudou. Atualize a página e tente de novo." };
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
  const { palavras, valorCentavos } = lerProcura(q);
  if (!u || !palavras.length) return [];
  const base = () =>
    u.supabase
      .from("transacoes")
      .select("id, descricao, data, valor_centavos, tipo, categoria:categorias(nome)")
      .neq("status", "cancelado")
      .order("data", { ascending: false, nullsFirst: true })
      .limit(12);
  type Linha = {
    id: string;
    descricao: string;
    data: string | null;
    valor_centavos: number;
    tipo: DadosLancamento["tipo"];
    categoria: { nome: string } | null;
  };
  const [pelaDescricao, peloValor, categorias, pessoas] = await Promise.all([
    palavras.reduce((busca, p) => busca.ilike("descricao_normalizada", `%${p}%`), base()).returns<Linha[]>(),
    valorCentavos ? base().eq("valor_centavos", valorCentavos).returns<Linha[]>() : null,
    u.supabase.from("categorias").select("id, nome"),
    u.supabase.from("pessoas").select("id, nome"),
  ]);
  if (pelaDescricao.error) throw pelaDescricao.error;
  const ids = (l: { id: string; nome: string }[] | null) => nomesQueCasam(l ?? [], palavras).map((x) => x.id);
  const [cats, gente] = [ids(categorias.data), ids(pessoas.data)];
  const [pelaCategoria, pelaPessoa] = await Promise.all([
    cats.length ? base().in("categoria_id", cats).returns<Linha[]>() : null,
    gente.length ? base().in("pessoa_id", gente.slice(0, 50)).returns<Linha[]>() : null,
  ]);
  // Primeiro o que tem o nome ou o valor digitado; categoria e pessoa completam a lista.
  const unicas = new Map<string, Linha>();
  for (const l of [peloValor, pelaDescricao, pelaPessoa, pelaCategoria]) for (const t of l?.data ?? []) if (!unicas.has(t.id)) unicas.set(t.id, t);
  return [...unicas.values()].slice(0, 12).map((t) => ({
    id: t.id,
    descricao: t.descricao,
    data: t.data,
    valorCentavos: Number(t.valor_centavos),
    tipo: t.tipo,
    categoria: t.categoria?.nome ?? null,
  }));
}
