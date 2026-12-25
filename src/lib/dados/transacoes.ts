import "server-only";
import type { FormaPagamento, Movimento, Origem, TipoMovimento } from "@/lib/financas/tipos";
import type { Prioridade, StatusLancamento, TransacaoVista } from "@/lib/tipos-app";
import { type Cliente, lerPaginado } from "./sessao";

export const SELECT_TRANSACAO = `id, tipo, valor_centavos, data, hora, descricao, forma_pagamento, origem, observacao,
  eh_pagamento_fatura, reembolso_de_id, conta_id, conta_destino_id, categoria_id, pessoa_id, criado_em,
  status, prioridade, responsavel_id, vencimento, centro_custo_id, empreendimento_id, conferido,
  categoria:categorias(nome, cor, icone), pessoa:pessoas(nome), conta:contas!transacoes_conta_fk(nome),
  centro:centros_custo(nome), empreendimento:empreendimentos(nome), anexos(count)`;

export type LinhaTransacao = {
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
  status: StatusLancamento;
  prioridade: Prioridade;
  responsavel_id: string | null;
  vencimento: string | null;
  centro_custo_id: string | null;
  empreendimento_id: string | null;
  conferido: boolean;
  centro: { nome: string } | null;
  empreendimento: { nome: string } | null;
  anexos: { count: number }[];
  categoria: { nome: string; cor: string; icone: string } | null;
  pessoa: { nome: string } | null;
  conta: { nome: string } | null;
};

export function paraVista(l: LinhaTransacao): TransacaoVista {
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
    status: l.status,
    prioridade: l.prioridade,
    responsavelId: l.responsavel_id,
    vencimento: l.vencimento,
    centroCustoId: l.centro_custo_id,
    centroCusto: l.centro?.nome ?? null,
    empreendimentoId: l.empreendimento_id,
    empreendimento: l.empreendimento?.nome ?? null,
    conferido: l.conferido,
    anexos: l.anexos?.[0]?.count ?? 0,
  };
}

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
      .order("id")
      .range(de, de + 999)
      .returns<LinhaTransacao[]>();
    if (error) throw new Error("Não foi possível carregar os lançamentos.");
    todas.push(...data.map(paraVista));
    if (data.length < 1000) break;
  }
  return todas;
}

const selecionarTransacoes = (supabase: Cliente) => supabase.from("transacoes").select(SELECT_TRANSACAO);

/** Todos os lançamentos que passam por um filtro livre, em páginas. */
export async function lerTransacoes(
  supabase: Cliente,
  filtro: (q: ReturnType<typeof selecionarTransacoes>) => ReturnType<typeof selecionarTransacoes>,
): Promise<TransacaoVista[]> {
  const linhas = await lerPaginado<LinhaTransacao>((de, ate) =>
    filtro(selecionarTransacoes(supabase)).order("data", { ascending: false, nullsFirst: true }).order("id").range(de, ate).returns<LinhaTransacao[]>(),
  );
  return linhas.map(paraVista);
}

/** Fila de trabalho: lançamentos em aberto de qualquer data (até 1000), agrupados por dia na lista. */
export async function transacoesDaFila(supabase: Cliente, fila: "revisao" | "meus" | "abertos" | "espera", eu: string): Promise<TransacaoVista[]> {
  let q = supabase.from("transacoes").select(SELECT_TRANSACAO);
  if (fila === "revisao") q = q.in("status", ["pendente", "em_revisao"]);
  else if (fila === "meus") q = q.eq("responsavel_id", eu).in("status", ["pendente", "em_revisao", "aprovado"]);
  else if (fila === "espera") q = q.is("data", null).neq("status", "cancelado");
  else q = q.in("status", ["pendente", "em_revisao", "aprovado"]);
  const { data, error } = await q
    .order("data", { ascending: false, nullsFirst: true })
    .order("criado_em", { ascending: false })
    .order("id")
    .limit(1000)
    .returns<LinhaTransacao[]>();
  if (error) throw new Error("Não foi possível carregar a fila.");
  return data.map(paraVista);
}

export async function transacoesSemData(supabase: Cliente) {
  const linhas = await lerPaginado<LinhaTransacao>((de, ate) =>
    selecionarTransacoes(supabase)
      .is("data", null)
      .neq("status", "cancelado")
      .order("criado_em", { ascending: false })
      .order("id")
      .range(de, ate)
      .returns<LinhaTransacao[]>(),
  );
  return linhas.map(paraVista);
}

export async function ultimasTransacoes(supabase: Cliente, n: number) {
  const { data } = await supabase
    .from("transacoes")
    .select(SELECT_TRANSACAO)
    .neq("status", "cancelado")
    .order("criado_em", { ascending: false })
    .limit(n)
    .returns<LinhaTransacao[]>();
  return (data ?? []).map(paraVista);
}

export function paraMovimentos(ts: TransacaoVista[]): Movimento[] {
  return ts;
}
