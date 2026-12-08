import "server-only";
import { redirect } from "next/navigation";
import { usuarioAtual } from "@/lib/supabase/server";
import type { FormaPagamento, ModoCartao, Movimento, Origem, TipoMovimento } from "@/lib/financas/tipos";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import type { Categoria, Conta, DadosApp, Pessoa, Perfil, TransacaoVista } from "@/lib/tipos-app";

export type { Categoria, Conta, DadosApp, Pessoa, Perfil, TransacaoVista };

const SELECT_TRANSACAO = `id, tipo, valor_centavos, data, hora, descricao, forma_pagamento, origem, observacao,
  eh_pagamento_fatura, reembolso_de_id, conta_id, conta_destino_id, categoria_id, pessoa_id, criado_em,
  categoria:categorias(nome, cor, icone), pessoa:pessoas(nome), conta:contas!transacoes_usuario_id_conta_id_fkey(nome)`;

type LinhaTransacao = {
  id: string;
  tipo: TipoMovimento;
  valor_centavos: number | string;
  data: string | null;
  hora: string | null;
  descricao: string;
  forma_pagamento: FormaPagamento | null;
  origem: Origem;
  observacao: string | null;
  eh_pagamento_fatura: boolean;
  reembolso_de_id: string | null;
  conta_id: string | null;
  conta_destino_id: string | null;
  categoria_id: string | null;
  pessoa_id: string | null;
  criado_em: string;
  categoria: { nome: string; cor: string; icone: string } | null;
  pessoa: { nome: string } | null;
  conta: { nome: string } | null;
};

function paraVista(l: LinhaTransacao): TransacaoVista {
  return {
    id: l.id,
    tipo: l.tipo,
    valorCentavos: Number(l.valor_centavos),
    data: l.data,
    hora: l.hora ? l.hora.slice(0, 5) : null,
    descricao: l.descricao,
    categoria: l.categoria?.nome ?? null,
    categoriaId: l.categoria_id,
    categoriaCor: l.categoria?.cor ?? null,
    categoriaIcone: l.categoria?.icone ?? null,
    pessoa: l.pessoa?.nome ?? null,
    pessoaId: l.pessoa_id,
    formaPagamento: l.forma_pagamento,
    ehPagamentoFatura: l.eh_pagamento_fatura,
    reembolsoDeId: l.reembolso_de_id,
    contaId: l.conta_id,
    contaNome: l.conta?.nome ?? null,
    contaDestinoId: l.conta_destino_id,
    observacao: l.observacao,
    origem: l.origem,
    criadoEm: l.criado_em,
  };
}

/** Exige login e devolve o cliente + perfil. Manda para /entrar se não estiver logado. */
export async function exigirUsuario() {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const { data: perfil } = await u.supabase
    .from("usuarios")
    .select("id, nome, modo_cartao, apagar_originais, onboarding_ok, cartao_dia_fechamento, cartao_dia_vencimento")
    .eq("id", u.id)
    .single<Perfil>();
  if (!perfil) redirect("/entrar");
  return { ...u, perfil };
}

export type Cliente = Awaited<ReturnType<typeof exigirUsuario>>["supabase"];

export async function transacoesDoPeriodo(supabase: Cliente, inicio: string, fim: string): Promise<TransacaoVista[]> {
  const todas: TransacaoVista[] = [];
  // Paginado: o PostgREST devolve no máximo 1000 linhas por chamada.
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("transacoes")
      .select(SELECT_TRANSACAO)
      .gte("data", inicio)
      .lte("data", fim)
      .order("data", { ascending: false })
      .order("hora", { ascending: false, nullsFirst: false })
      .order("criado_em", { ascending: false })
      .range(de, de + 999)
      .returns<LinhaTransacao[]>();
    if (error) throw new Error("Não foi possível carregar os lançamentos.");
    todas.push(...data.map(paraVista));
    if (data.length < 1000) break;
  }
  return todas;
}

export async function transacoesSemData(supabase: Cliente) {
  const { data } = await supabase
    .from("transacoes")
    .select(SELECT_TRANSACAO)
    .is("data", null)
    .order("criado_em", { ascending: false })
    .returns<LinhaTransacao[]>();
  return (data ?? []).map(paraVista);
}

export async function ultimasTransacoes(supabase: Cliente, n: number) {
  const { data } = await supabase
    .from("transacoes")
    .select(SELECT_TRANSACAO)
    .order("criado_em", { ascending: false })
    .limit(n)
    .returns<LinhaTransacao[]>();
  return (data ?? []).map(paraVista);
}

export async function listarRegras(supabase: Cliente): Promise<RegraCategorizacao[]> {
  const { data } = await supabase
    .from("regras_categorizacao")
    .select("padrao, categoria:categorias(nome)")
    .returns<{ padrao: string; categoria: { nome: string } | null }[]>();
  return (data ?? []).filter((r) => r.categoria).map((r) => ({ padrao: r.padrao, categoria: r.categoria!.nome }));
}

export async function listarCategorias(supabase: Cliente, incluirArquivadas = false): Promise<Categoria[]> {
  let q = supabase.from("categorias").select("id, nome, cor, icone, arquivada").order("ordem").order("nome");
  if (!incluirArquivadas) q = q.eq("arquivada", false);
  const { data } = await q;
  return (data ?? []).map((c) => ({ ...c, usos: 0 }));
}

/** Tudo o que o "casco" do site precisa: header, modal de adicionar, ⌘K. */
export async function carregarDadosApp(): Promise<DadosApp> {
  const { supabase, perfil, email } = await exigirUsuario();
  const [cats, pessoas, contas, regras, usos] = await Promise.all([
    listarCategorias(supabase),
    supabase.from("pessoas").select("id, nome").order("nome"),
    supabase.from("contas").select("id, nome, tipo, arquivada").eq("arquivada", false).order("criado_em"),
    listarRegras(supabase),
    supabase.from("transacoes").select("categoria_id").not("categoria_id", "is", null).order("criado_em", { ascending: false }).limit(500),
  ]);
  const contagem = new Map<string, number>();
  (usos.data ?? []).forEach((u) => contagem.set(u.categoria_id!, (contagem.get(u.categoria_id!) ?? 0) + 1));
  return {
    perfil,
    email,
    categorias: cats.map((c) => ({ ...c, usos: contagem.get(c.id) ?? 0 })),
    pessoas: (pessoas.data ?? []) as Pessoa[],
    contas: (contas.data ?? []) as Conta[],
    regras,
  };
}

export function paraMovimentos(ts: TransacaoVista[]): Movimento[] {
  return ts;
}

export type { ModoCartao };

export interface RecorrenciaVista {
  id: string;
  descricao: string;
  tipo: TipoMovimento;
  valorCentavos: number;
  frequencia: "semanal" | "mensal" | "anual";
  proximaData: string;
  ativa: boolean;
  categoriaId: string | null;
}

export async function listarRecorrencias(supabase: Cliente): Promise<RecorrenciaVista[]> {
  const { data } = await supabase
    .from("recorrencias")
    .select("id, descricao, tipo, valor_centavos, frequencia, proxima_data, ativa, categoria_id")
    .order("proxima_data");
  return (data ?? []).map((r) => ({
    id: r.id,
    descricao: r.descricao,
    tipo: r.tipo,
    valorCentavos: Number(r.valor_centavos),
    frequencia: r.frequencia,
    proximaData: r.proxima_data,
    ativa: r.ativa,
    categoriaId: r.categoria_id,
  }));
}
