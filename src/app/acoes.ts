"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { alertarNovoAcesso } from "@/lib/alerta-acesso";
import { z } from "zod";
import { criarClienteServidor, usuarioAtual } from "@/lib/supabase/server";
import { chaveDuplicata, capitalizar, normalizar } from "@/lib/financas/texto";
import { formatarData, hojeISO, FUSO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { emailDoUsuario, PADRAO_USUARIO } from "@/lib/login";
import { comoTrocarSenha, forcaSenha } from "@/lib/senha";
import { MAX_PARCELAS, parcelar } from "@/lib/financas/parcelas";
import { foraDoNormal } from "@/lib/financas/comparativo";
import { cliente as clienteSemLogin, tempoDeEspera, tentar } from "@/lib/limite-login";
import { ErroVisivel, erroDoBanco, mensagemSegura, registrarErro } from "@/lib/seguranca";
import { mesCurto } from "@/lib/financas/periodo";
import type { StatusLancamento, TipoPessoa } from "@/lib/tipos-app";

const uuid = z.uuid();
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data inválida");
type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

const esquemaLancamento = z.object({
  tipo: z.enum(["entrada", "saida", "investimento", "transferencia"]),
  valorCentavos: z.number().int().positive("Informe um valor maior que zero").max(100_000_000_00, "Valor alto demais"),
  data: dataISO.nullable(),
  descricao: z.string().trim().max(120),
  categoriaId: uuid.nullable(),
  pessoa: z.string().trim().max(60).nullable(),
  contaId: uuid.nullable(),
  contaDestinoId: uuid.nullable(),
  observacao: z.string().trim().max(500).nullable(),
  ehPagamentoFatura: z.boolean(),
  // Fluxo de equipe (opcionais: quem não envia mantém o valor atual)
  status: z.enum(["pendente", "em_revisao", "aprovado", "pago", "cancelado"]).optional(),
  prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
  responsavelId: uuid.nullable().optional(),
  vencimento: dataISO.nullable().optional(),
  centroCustoId: uuid.nullable().optional(),
  empreendimentoId: uuid.nullable().optional(),
  conferido: z.boolean().optional(),
});

export type DadosLancamento = z.infer<typeof esquemaLancamento>;

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string } | { ok: false; duplicata: string };

/** Endereço do site: variável de ambiente ou o próprio domínio da requisição (Vercel, celular na rede etc.). */
async function origemDoSite(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

function revalidar() {
  revalidatePath("/", "layout");
}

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

function horaAgora(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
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

async function montarLinha(supabase: Cliente, t: DadosLancamento) {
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
    },
    descricao,
  };
}

// ---------------------------------------------------------------- criar
export async function criarLancamento(
  entrada: DadosLancamento & {
    confirmarDuplicata?: boolean;
    categoriaSugeridaId?: string | null;
    /** Compra parcelada: cria uma parcela por mês a partir da data (só gastos com data). */
    parcelas?: number;
  },
): Promise<Resultado<{ id: string; mensagem: string; ids?: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquemaLancamento.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const t = p.data;
  const { supabase } = u;
  try {
    const { linha, descricao } = await montarLinha(supabase, t);
    const n = t.tipo === "saida" && t.data && Number.isInteger(entrada.parcelas) && entrada.parcelas! > 1 ? Math.min(MAX_PARCELAS, entrada.parcelas!) : 1;
    const chaveParcela = (i: number) => `${linha.chave_dedup}|parcela|${i}/${n}`;
    if (!entrada.confirmarDuplicata) {
      const { data: igual } = await supabase
        .from("transacoes")
        .select("id")
        .eq("chave_dedup", n > 1 ? chaveParcela(1) : linha.chave_dedup)
        .neq("status", "cancelado")
        .limit(1);
      if (igual?.length) {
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
          })),
        )
        .select("id, data")
        .order("data");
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
      .insert({ ...linha, hora, origem: "manual" })
      .select("id")
      .single();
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
      "tipo, valor_centavos, data, descricao, categoria_id, conta_id, conta_destino_id, observacao, eh_pagamento_fatura, status, prioridade, responsavel_id, vencimento, centro_custo_id, empreendimento_id, conferido, pessoa:pessoas(nome)",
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
      pessoa: { nome: string } | null;
    }>();
  if (!antes) return { ok: false, erro: "Lançamento não encontrado." };
  try {
    const { linha } = await montarLinha(supabase, p.data);
    const { error } = await supabase.from("transacoes").update(linha).eq("id", id);
    if (error) return { ok: false, erro: "Não foi possível salvar a edição." };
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
export async function aplicarCategoriaSemelhantes(id: string, categoriaId: string) {
  const u = await usuarioAtual();
  if (!u) return { ok: false, alteradas: 0 };
  const { data: t } = await u.supabase.from("transacoes").select("descricao_normalizada").eq("id", uuid.parse(id)).single();
  if (!t) return { ok: false, alteradas: 0 };
  const { data } = await u.supabase
    .from("transacoes")
    .update({ categoria_id: uuid.parse(categoriaId) })
    .eq("tipo", "saida")
    .eq("descricao_normalizada", t.descricao_normalizada)
    .select("id");
  await u.supabase
    .from("regras_categorizacao")
    .upsert(
      { usuario_id: u.id, padrao: t.descricao_normalizada, categoria_id: categoriaId, atualizado_em: new Date().toISOString() },
      { onConflict: "empresa_id,padrao" },
    );
  revalidar();
  return { ok: true, alteradas: data?.length ?? 0 };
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
  for (let i = 0; i < lista.data.length; i += 200) {
    const { data, error } = await u.supabase
      .from("transacoes")
      .update({ status: "cancelado" })
      .in("id", lista.data.slice(i, i + 200))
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

export async function alterarCategoriaEmMassa(ids: string[], categoriaId: string) {
  const u = await usuarioAtual();
  if (!u) return { ok: false };
  await u.supabase
    .from("transacoes")
    .update({ categoria_id: uuid.parse(categoriaId) })
    .in("id", z.array(uuid).max(1000).parse(ids))
    .eq("tipo", "saida");
  revalidar();
  return { ok: true };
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

// ---------------------------------------------------------------- recorrências
export async function lancarRecorrencia(id: string): Promise<Resultado<{ mensagem: string }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou." };
  const { data: r } = await u.supabase
    .from("recorrencias")
    .select("id, descricao, tipo, valor_centavos, categoria_id, pessoa_id, conta_id, forma_pagamento, frequencia, proxima_data")
    .eq("id", uuid.parse(id))
    .single();
  if (!r) return { ok: false, erro: "Recorrência não encontrada." };
  const contaId = r.conta_id ?? (await contaPadrao(u.supabase));
  const { error } = await u.supabase.from("transacoes").insert({
    tipo: r.tipo,
    valor_centavos: r.valor_centavos,
    data: r.proxima_data,
    descricao: r.descricao,
    descricao_normalizada: normalizar(r.descricao),
    categoria_id: r.categoria_id,
    pessoa_id: r.pessoa_id,
    conta_id: contaId,
    forma_pagamento: r.forma_pagamento,
    origem: "recorrencia",
    recorrencia_id: r.id,
    chave_dedup: chaveDuplicata({ data: r.proxima_data, valorCentavos: Number(r.valor_centavos), descricao: r.descricao, contaId }),
  });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível lançar.") };
  const prox = new Date(`${r.proxima_data}T12:00:00Z`);
  if (r.frequencia === "semanal") prox.setUTCDate(prox.getUTCDate() + 7);
  else if (r.frequencia === "anual") prox.setUTCFullYear(prox.getUTCFullYear() + 1);
  else prox.setUTCMonth(prox.getUTCMonth() + 1);
  await u.supabase
    .from("recorrencias")
    .update({ proxima_data: prox.toISOString().slice(0, 10) })
    .eq("id", r.id);
  revalidar();
  return { ok: true, mensagem: `${r.descricao} lançado` };
}

// ---------------------------------------------------------------- conta e sessão
export async function salvarModoCartao(modo: "por_compra" | "so_fatura") {
  const u = await usuarioAtual();
  if (!u) return;
  await u.supabase
    .from("usuarios")
    .update({ modo_cartao: z.enum(["por_compra", "so_fatura"]).parse(modo) })
    .eq("id", u.id);
  revalidar();
}

export async function concluirOnboarding(entrada: { modo: "por_compra" | "so_fatura"; remover: string[] }) {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const modo = z.enum(["por_compra", "so_fatura"]).parse(entrada.modo);
  const remover = z.array(uuid).parse(entrada.remover);
  if (remover.length) await u.supabase.from("categorias").update({ arquivada: true }).in("id", remover);
  await u.supabase.from("usuarios").update({ modo_cartao: modo, onboarding_ok: true }).eq("id", u.id);
  redirect("/?novo=1");
}

export type EstadoEntrar = { ok: boolean; mensagem: string } | null;

export async function entrarComSenha(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const usuario = String(form.get("usuario") ?? "")
    .trim()
    .toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!usuario || !senha) return { ok: false, mensagem: "Digite usuário e senha." };
  if (usuario.length > 120 || senha.length > 200) return { ok: false, mensagem: "Usuário ou senha incorretos." };
  const email = emailDoUsuario(usuario);
  const limite = await tentar("login", email);
  if (limite.segundos > 0) {
    return { ok: false, mensagem: `Muitas tentativas erradas. Por segurança, espere ${tempoDeEspera(limite.segundos)} e tente de novo.` };
  }
  const supabase = await criarClienteServidor();
  const { data: entrou, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (!error) await limite.acertou();
  if (error) {
    if (error.code === "invalid_credentials") {
      // Um pouco de espera a cada erro deixa adivinhar senhas bem mais lento.
      await new Promise((ok) => setTimeout(ok, 600));
      return { ok: false, mensagem: "Usuário ou senha incorretos." };
    }
    return { ok: false, mensagem: "Não foi possível entrar agora. Tente em alguns minutos." };
  }
  // Duas etapas ativas: falta o código do app antes de ver qualquer dado.
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const precisaCodigo = nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2";
  const userAgent = (await headers()).get("user-agent");
  if (entrou.user) after(() => alertarNovoAcesso(entrou.user.id, userAgent, precisaCodigo).catch(() => {}));
  redirect(precisaCodigo ? "/entrar/codigo" : "/");
}

const ERROS_CADASTRO: Record<string, string> = {
  usuario_existe: "Esse usuário já existe. Escolha outro (ou entre com ele).",
  usuario_reservado: "Esse nome de usuário é reservado. Escolha outro.",
  usuario_invalido: "Use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado, sem espaços.",
  senha_invalida: "A senha precisa ter pelo menos 8 caracteres.",
  senha_fraca: "Essa senha é fácil de adivinhar. Misture palavras, números ou símbolos.",
  muitos_cadastros: "Muitas contas novas foram criadas agora. Espere um pouco e tente de novo.",
};

/** Cria uma conta com usuário e senha (sem e-mail) e já entra nela. */
export async function criarConta(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const usuario = String(form.get("usuario") ?? "")
    .trim()
    .toLowerCase();
  const senha = String(form.get("senha") ?? "");
  const nome = String(form.get("nome") ?? "")
    .trim()
    .slice(0, 60);
  if (!PADRAO_USUARIO.test(usuario)) return { ok: false, mensagem: ERROS_CADASTRO.usuario_invalido };
  if (senha.length < 8 || senha.length > 72) return { ok: false, mensagem: ERROS_CADASTRO.senha_invalida };
  if (senha.toLowerCase().includes(usuario)) return { ok: false, mensagem: "A senha não pode conter o nome de usuário." };
  if (forcaSenha(senha, usuario).nivel < 2) return { ok: false, mensagem: ERROS_CADASTRO.senha_fraca };
  // No máximo 15 tentativas de cadastro a cada 15 minutos por aparelho, contando as que falham (contra robôs).
  const limite = await tentar("cadastro");
  if (limite.segundos > 0) return { ok: false, mensagem: `Muitas tentativas de cadastro daqui. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.` };

  const { data: criada, error } = await clienteSemLogin().rpc("criar_conta", {
    p_segredo: process.env.CRON_SECRET ?? "",
    p_usuario: usuario,
    p_senha: senha,
    p_nome: nome,
  });
  if (error) {
    const codigo = Object.keys(ERROS_CADASTRO).find((k) => error.message.includes(k));
    if (codigo) return { ok: false, mensagem: ERROS_CADASTRO[codigo] };
    registrarErro("cadastro", error);
    return { ok: false, mensagem: "Não foi possível criar a conta agora. Tente de novo." };
  }
  // Sem o segredo do servidor, o banco responde "usuário repetido" com null (assim consegue contar a tentativa).
  if (!criada) return { ok: false, mensagem: ERROS_CADASTRO.usuario_existe };

  const supabase = await criarClienteServidor();
  const { error: erroEntrar } = await supabase.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: senha });
  if (erroEntrar) return { ok: false, mensagem: "Conta criada! Agora é só entrar com seu usuário e senha." };
  redirect("/boas-vindas");
}

/** Troca a senha de quem já está logado. Pede a atual: quem pegou só o aparelho aberto não toma a conta. */
export async function definirSenha(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const senha = String(form.get("senha") ?? "");
  const confirmacao = String(form.get("confirmacao") ?? "");
  if (senha.length < 8) return { ok: false, mensagem: "A senha precisa ter pelo menos 8 caracteres." };
  if (senha.length > 72) return { ok: false, mensagem: "A senha pode ter no máximo 72 caracteres." };
  if (senha !== confirmacao) return { ok: false, mensagem: "As duas senhas não são iguais." };
  const supabase = await criarClienteServidor();
  const { data: sessao } = await supabase.auth.getClaims();
  const email = sessao?.claims?.email as string | undefined;
  if (!email) return { ok: false, mensagem: "Sua sessão expirou. Entre de novo." };
  if (forcaSenha(senha, email.split("@")[0]).nivel < 2) return { ok: false, mensagem: ERROS_CADASTRO.senha_fraca };
  const modo = comoTrocarSenha(sessao!.claims.amr);
  if (modo === "entrar-de-novo") return { ok: false, mensagem: "Por segurança, saia e entre de novo antes de trocar a senha." };
  if (modo === "pedir-atual") {
    const atual = String(form.get("atual") ?? "");
    if (!atual || atual.length > 200) return { ok: false, mensagem: "Digite a sua senha atual." };
    const limite = await tentar("login", email);
    if (limite.segundos > 0) return { ok: false, mensagem: `Muitas tentativas erradas. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.` };
    // Um cliente à parte, para não mexer na sessão em uso; a sessão criada só para conferir é encerrada em seguida.
    const conferencia = clienteSemLogin();
    const { error: errada } = await conferencia.auth.signInWithPassword({ email, password: atual });
    if (errada) {
      return {
        ok: false,
        mensagem: errada.code === "invalid_credentials" ? "A senha atual não confere." : "Não foi possível conferir a senha agora. Tente de novo.",
      };
    }
    await Promise.all([limite.acertou(), conferencia.auth.signOut({ scope: "local" })]);
  }
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    if (error.code === "same_password") return { ok: false, mensagem: "Essa já é a sua senha atual. Escolha outra." };
    if (error.code === "weak_password") return { ok: false, mensagem: "Essa senha é fraca demais. Use uma mais longa ou misture letras e números." };
    if (error.code === "reauthentication_needed") return { ok: false, mensagem: "Por segurança, saia e entre de novo antes de trocar a senha." };
    return { ok: false, mensagem: "Não foi possível salvar a senha. Tente de novo." };
  }
  // Quem estava com a senha antiga em outro aparelho precisa entrar de novo.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/");
}

export async function entrarComGoogle() {
  const supabase = await criarClienteServidor();
  const origem = await origemDoSite();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origem}/auth/callback` } });
  if (error || !data.url) redirect("/entrar?erro=google");
  redirect(data.url);
}

export async function sair() {
  const supabase = await criarClienteServidor();
  // Só este aparelho; "Sair de todos os aparelhos" fica em Ajustes → Segurança.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/entrar");
}

export async function excluirMinhaConta() {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  // Os arquivos das empresas que são só dela saem primeiro: depois não haveria mais permissão para apagar.
  const { data: arquivos, error: recusado } = await u.supabase.rpc("arquivos_da_minha_conta");
  if (recusado) throw new ErroVisivel("Não foi possível excluir a conta.");
  const lista = (arquivos ?? []) as string[];
  for (let i = 0; i < lista.length; i += 500) {
    const { error: falhou } = await u.supabase.storage.from("anexos").remove(lista.slice(i, i + 500));
    if (falhou) throw new ErroVisivel("Não foi possível apagar os anexos agora. Tente de novo.");
  }
  const { error } = await u.supabase.rpc("excluir_minha_conta");
  if (error) throw new ErroVisivel("Não foi possível excluir a conta.");
  await u.supabase.auth.signOut();
  redirect("/entrar?excluida=1");
}

// ---------------------------------------------------------------- "na espera": receber (ou pagar)
/**
 * Dá baixa num lançamento "na espera" na data informada.
 * Valor inteiro: o próprio lançamento ganha a data. Parte do valor: cria um lançamento com a data e o
 * valor recebido, e o restante continua na espera.
 */
export async function receberDaEspera(
  id: string,
  data: string,
  valorCentavos: number,
): Promise<Resultado<{ parcial: boolean; novoId: string | null; valorAntes: number }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou." };
  const d = dataISO.parse(data);
  const valor = z.number().int().positive().parse(valorCentavos);
  const { data: t } = await u.supabase.from("transacoes").select(COLUNAS_COPIAVEIS).eq("id", uuid.parse(id)).single();
  if (!t) return { ok: false, erro: "Lançamento não encontrado." };
  if (t.data !== null) return { ok: false, erro: "Esse lançamento já tem data." };
  const total = Number(t.valor_centavos);
  if (valor > total) return { ok: false, erro: "O valor recebido é maior que o esperado." };
  const desc = String(t.descricao);
  const conta = t.conta_id as string | null;

  if (valor === total) {
    const { error } = await u.supabase
      .from("transacoes")
      .update({ data: d, chave_dedup: chaveDuplicata({ data: d, valorCentavos: total, descricao: desc, contaId: conta }) })
      .eq("id", id);
    if (error) return { ok: false, erro: "Não foi possível salvar agora." };
    revalidar();
    return { ok: true, parcial: false, novoId: null, valorAntes: total };
  }

  const { id: _id, criado_em: _c, importacao_id: _i, ...resto } = t as Record<string, unknown>;
  void _id;
  void _c;
  void _i;
  const { data: nova, error } = await u.supabase
    .from("transacoes")
    .insert({
      ...resto,
      data: d,
      hora: null,
      valor_centavos: valor,
      origem: "manual",
      chave_dedup: chaveDuplicata({ data: d, valorCentavos: valor, descricao: desc, contaId: conta }),
    })
    .select("id")
    .single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar agora.") };
  const restante = total - valor;
  await u.supabase
    .from("transacoes")
    .update({ valor_centavos: restante, chave_dedup: chaveDuplicata({ data: null, valorCentavos: restante, descricao: desc, contaId: conta }) })
    .eq("id", id);
  revalidar();
  return { ok: true, parcial: true, novoId: nova.id, valorAntes: total };
}

/** Desfaz receberDaEspera: tudo volta para a espera como estava. */
/** Marca uma conta como paga (ou recebida) na data informada. Devolve como estava, para "Desfazer". */
export async function darBaixa(id: string, data: string): Promise<Resultado<{ antes: { status: StatusLancamento; data: string | null } }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const e = z.object({ id: uuid, data: z.iso.date() }).safeParse({ id, data });
  if (!e.success || data > hojeISO()) return { ok: false, erro: "Escolha uma data até hoje." };
  const { data: antes } = await u.supabase
    .from("transacoes")
    .select("status, data")
    .eq("id", id)
    .in("status", ["pendente", "em_revisao", "aprovado"])
    .maybeSingle<{ status: StatusLancamento; data: string | null }>();
  if (!antes) return { ok: false, erro: "Essa conta já foi paga ou cancelada. Atualize a página." };
  const { data: mudou, error } = await u.supabase.from("transacoes").update({ status: "pago", data }).eq("id", id).eq("status", antes.status).select("id");
  if (error || !mudou.length) return { ok: false, erro: "Não foi possível salvar. Seu acesso pode ser só de consulta." };
  revalidar();
  return { ok: true, antes };
}

/** Desfaz a baixa: volta à situação e à data de antes. */
export async function desfazerBaixa(id: string, antes: { status: StatusLancamento; data: string | null }): Promise<{ ok: boolean }> {
  const u = await usuarioAtual();
  const e = z.object({ id: uuid, status: z.enum(["pendente", "em_revisao", "aprovado"]), data: z.iso.date().nullable() }).safeParse({ id, ...antes });
  if (!u || !e.success) return { ok: false };
  const { data, error } = await u.supabase
    .from("transacoes")
    .update({ status: e.data.status, data: e.data.data })
    .eq("id", id)
    .eq("status", "pago")
    .select("id");
  revalidar();
  return { ok: !error && data.length > 0 };
}

export async function desfazerRecebimento(id: string, novoId: string | null, valorAntes: number) {
  const u = await usuarioAtual();
  if (!u) return { ok: false };
  const { data: t } = await u.supabase.from("transacoes").select("descricao, conta_id").eq("id", uuid.parse(id)).single();
  if (!t) return { ok: false };
  if (novoId) await u.supabase.from("transacoes").update({ status: "cancelado" }).eq("id", uuid.parse(novoId));
  const valor = z.number().int().positive().max(100_000_000_00).parse(valorAntes);
  await u.supabase
    .from("transacoes")
    .update({
      data: null,
      valor_centavos: valor,
      chave_dedup: chaveDuplicata({ data: null, valorCentavos: valor, descricao: t.descricao, contaId: t.conta_id }),
    })
    .eq("id", id);
  revalidar();
  return { ok: true };
}

// ---------------------------------------------------------------- rachar a conta
const esquemaRacha = z.object({
  transacaoId: uuid,
  partes: z
    .array(z.object({ pessoa: z.string().trim().min(1, "Falta o nome de alguém").max(60), valorCentavos: z.number().int().positive().max(100_000_000_00) }))
    .min(1, "Escolha com quem rachar")
    .max(20),
});

/**
 * Rachar um gasto: cada parte vira "a receber" na espera (entrada sem data, com a pessoa),
 * e aparece em "Quem te deve" com a cobrança pronta. O gasto original continua inteiro:
 * você pagou tudo, e o dinheiro de cada um entra quando ele te pagar.
 */
export async function racharLancamento(entrada: z.infer<typeof esquemaRacha>): Promise<Resultado<{ mensagem: string; ids: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquemaRacha.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const { supabase } = u;
  const { data: original } = await supabase.from("transacoes").select("id, descricao, valor_centavos, data, tipo").eq("id", p.data.transacaoId).maybeSingle();
  if (!original || original.tipo !== "saida") return { ok: false, erro: "Só dá para rachar um gasto." };
  const soma = p.data.partes.reduce((s, x) => s + x.valorCentavos, 0);
  if (soma > Number(original.valor_centavos)) return { ok: false, erro: "As partes somam mais do que o gasto." };
  try {
    const linhas = [];
    for (const parte of p.data.partes) {
      const { linha } = await montarLinha(supabase, {
        tipo: "entrada",
        valorCentavos: parte.valorCentavos,
        data: null,
        descricao: `Parte de ${original.descricao}`.slice(0, 120),
        categoriaId: null,
        pessoa: parte.pessoa,
        contaId: null,
        contaDestinoId: null,
        observacao: `Rachado de "${original.descricao}"${original.data ? ` (${formatarData(original.data)})` : ""}`,
        ehPagamentoFatura: false,
      });
      linhas.push({ ...linha, origem: "manual" as const, chave_dedup: `${linha.chave_dedup}|racha|${original.id}|${normalizar(parte.pessoa)}` });
    }
    const { data, error } = await supabase.from("transacoes").insert(linhas).select("id");
    if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar a divisão. Tente de novo.") };
    revalidar();
    const nomes = p.data.partes.map((x) => capitalizar(x.pessoa).split(/\s+/)[0]);
    const quem = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
    return { ok: true, ids: (data ?? []).map((d) => d.id), mensagem: `${quem} ${nomes.length === 1 ? "te deve" : "te devem"} ${formatarBRL(soma)}` };
  } catch (e) {
    return { ok: false, erro: mensagemSegura(e, "Não foi possível rachar agora. Tente de novo.") };
  }
}
