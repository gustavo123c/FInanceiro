import "server-only";
import { disputada, partidaDoSaldo, saldoNoInicio } from "@/lib/financas/conciliacao";
import { fimDoMes, hojeISO, inicioDoMes, somarDias } from "@/lib/financas/datas";
import type { ContaComSaldo, Extrato, ItemExtrato, Sincronizacao, TransacaoVista } from "@/lib/tipos-app";
import { type LinhaTransacao, paraVista, SELECT_TRANSACAO } from "./transacoes";
import { type Cliente, lerPaginado } from "./sessao";
import { saldosDasContas } from "./contas";

type LinhaItem = { id: string; data: string; valor_centavos: number; descricao: string; ignorado: boolean; transacao?: LinhaTransacao | null };

const paraItem = (l: LinhaItem): ItemExtrato => ({
  id: l.id,
  data: l.data,
  valorCentavos: Number(l.valor_centavos),
  descricao: l.descricao,
  ignorado: l.ignorado,
  transacao: l.transacao ? paraVista(l.transacao) : null,
});

export const MAX_CONFERIDOS = 200;

/** Tudo o que a tela de conciliação de uma conta precisa; null se a conta não existe nesta empresa. */
/** Histórico de importações e sincronizações, da mais recente para a mais antiga. */
export async function listarSincronizacoes(supabase: Cliente, filtro: { contaId?: string; conexaoId?: string } = {}, limite = 30): Promise<Sincronizacao[]> {
  let q = supabase
    .from("sincronizacoes")
    .select(
      "id, origem, iniciada_em, terminada_em, situacao, importadas, ignoradas, com_erro, erros, mensagem, conta:contas(nome), extrato:extratos(inicio, fim)",
    );
  if (filtro.contaId) q = q.eq("conta_id", filtro.contaId);
  if (filtro.conexaoId) q = q.eq("conexao_id", filtro.conexaoId);
  const { data, error } = await q.order("iniciada_em", { ascending: false }).limit(limite).returns<
    {
      id: string;
      origem: string;
      iniciada_em: string;
      terminada_em: string;
      situacao: Sincronizacao["situacao"];
      importadas: number;
      ignoradas: number;
      com_erro: number;
      erros: Sincronizacao["erros"];
      mensagem: string | null;
      conta: { nome: string } | null;
      extrato: { inicio: string; fim: string } | null;
    }[]
  >();
  if (error) throw new Error("Não foi possível carregar o histórico de importações.");
  return data.map((s) => ({
    id: s.id,
    contaNome: s.conta?.nome ?? "Conta",
    origem: s.origem,
    iniciadaEm: s.iniciada_em,
    terminadaEm: s.terminada_em,
    situacao: s.situacao,
    importadas: s.importadas,
    ignoradas: s.ignoradas,
    comErro: s.com_erro,
    erros: s.erros,
    mensagem: s.mensagem,
    periodo: s.extrato,
  }));
}

/** Um lançamento que pode ser o par de um item do extrato. */
export type CandidatoVisto = TransacaoVista & {
  /** Compra do cartão que a pessoa anotou noutra conta */
  anotadaFora?: boolean;
  disputada?: boolean;
};

/** Gastos anotados em contas que não são cartão e que nenhum banco confirmou: podem ser compras deste cartão. */
async function anotadasFora(supabase: Cliente, cartaoId: string, de: string, ate: string): Promise<CandidatoVisto[]> {
  type Linha = LinhaTransacao & { itens: { conta_id: string }[] };
  const contas = await supabase.from("contas").select("id").neq("tipo", "cartao").neq("id", cartaoId).returns<{ id: string }[]>();
  if (contas.error) throw new Error("Não foi possível carregar as contas.");
  const ids = contas.data.map((c) => c.id);
  if (!ids.length) return [];
  const [lancadas, itens] = await Promise.all([
    lerPaginado<Linha>((a, b) =>
      supabase
        .from("transacoes")
        .select(`${SELECT_TRANSACAO}, itens:extrato_itens(conta_id)`)
        .in("conta_id", ids)
        .eq("tipo", "saida")
        .eq("status", "pago")
        .gte("data", de)
        .lte("data", ate)
        .order("data", { ascending: false })
        .order("id")
        .range(a, b)
        .returns<Linha[]>(),
    ),
    lerPaginado<{ conta_id: string; data: string; valor_centavos: number }>((a, b) =>
      supabase
        .from("extrato_itens")
        .select("conta_id, data, valor_centavos")
        .in("conta_id", ids)
        .is("transacao_id", null)
        .eq("ignorado", false)
        .eq("cancelado", false)
        .lt("valor_centavos", 0)
        .gte("data", de)
        .lte("data", ate)
        .order("id")
        .range(a, b),
    ),
  ]);
  const doOutroBanco = itens.map((i) => ({ contaId: i.conta_id, data: i.data, valorCentavos: Number(i.valor_centavos) }));
  return lancadas
    .filter((t) => !t.itens.length && !t.eh_pagamento_fatura)
    .map((t) => {
      const vista = paraVista(t);
      return { ...vista, anotadaFora: true, disputada: disputada(vista, doOutroBanco) };
    });
}

/** Tudo da conciliação de uma conta. Quem já tem o saldo passa a conta pronta e poupa o recálculo. */
export async function conciliacaoDaConta(supabase: Cliente, qual: string | ContaComSaldo) {
  const contaId = typeof qual === "string" ? qual : qual.id;
  const hoje = hojeISO();
  const [[conta], extratosDb, pendentes, conferidos, rejeicoes, historico, gastosDoMes, inicioDoUso] = await Promise.all([
    typeof qual === "string" ? saldosDasContas(supabase, contaId) : [qual],
    supabase
      .from("extratos")
      .select("id, nome_arquivo, conta_banco, inicio, fim, origem, saldo_centavos, saldo_data, criado_em")
      .eq("conta_id", contaId)
      .is("cancelado_em", null)
      .order("fim", { ascending: false })
      .order("criado_em", { ascending: false })
      .limit(200),
    lerPaginado<LinhaItem>((de, ate) =>
      supabase
        .from("extrato_itens")
        .select("id, data, valor_centavos, descricao, ignorado")
        .eq("conta_id", contaId)
        .is("transacao_id", null)
        .eq("ignorado", false)
        .eq("cancelado", false)
        .order("data", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("extrato_itens")
      .select(`id, data, valor_centavos, descricao, ignorado, transacao:transacoes(${SELECT_TRANSACAO})`)
      .eq("conta_id", contaId)
      .eq("cancelado", false)
      .or("transacao_id.not.is.null,ignorado.is.true")
      .order("data", { ascending: false })
      .order("id")
      .limit(MAX_CONFERIDOS)
      .returns<LinhaItem[]>(),
    lerPaginado<{ item_id: string; transacao_id: string }>((de, ate) =>
      supabase
        .from("conciliacao_rejeicoes")
        .select("item_id, transacao_id, item:extrato_itens!inner(conta_id)")
        .eq("item.conta_id", contaId)
        .order("id")
        .range(de, ate),
    ),
    listarSincronizacoes(supabase, { contaId }),
    // Só a página da conta mostra; a Conciliação já traz a conta pronta e não precisa.
    typeof qual === "string"
      ? lerPaginado<{ valor_centavos: number }>((de, ate) =>
          supabase
            .from("transacoes")
            .select("valor_centavos")
            .eq("conta_id", contaId)
            .eq("tipo", "saida")
            .eq("status", "pago")
            .gte("data", inicioDoMes(hoje))
            .lte("data", fimDoMes(hoje))
            .order("id")
            .range(de, ate),
        )
      : [],
    supabase.from("transacoes").select("data").eq("status", "pago").not("data", "is", null).order("data").limit(1).returns<{ data: string }[]>(),
  ]);
  if (!conta) return null;
  if (extratosDb.error || conferidos.error || inicioDoUso.error) throw new Error("Não foi possível carregar o extrato.");
  const extratos: Extrato[] = extratosDb.data.map((e) => ({
    id: e.id,
    nomeArquivo: e.nome_arquivo,
    contaBanco: e.conta_banco,
    inicio: e.inicio,
    fim: e.fim,
    origem: e.origem,
    saldo: e.saldo_data ? { centavos: Number(e.saldo_centavos), data: e.saldo_data } : null,
    criadoEm: e.criado_em,
  }));
  const ultimo = extratos[0];
  const gastoNoMes = gastosDoMes.reduce((s, t) => s + Number(t.valor_centavos), 0);
  /** O dia do primeiro lançamento da empresa: o que o banco traz de antes é de quando ninguém anotava aqui. */
  const desde = inicioDoUso.data[0]?.data ?? null;
  const negados = rejeicoes.map((r) => `${r.item_id}|${r.transacao_id}`);
  if (!ultimo) return { conta, extratos, pendentes: [], conferidos: [], candidatos: [], negados, historico, gastoNoMes, desde, saldoSugerido: null };

  // Lançamentos desta conta que ainda não fecharam com o banco: os do período e os em aberto ou sem data.
  type ComItens = LinhaTransacao & { itens: { conta_id: string }[] };
  const dias = [ultimo.inicio, ultimo.fim, ...pendentes.map((p) => p.data)].sort();
  const daConta = `conta_id.eq.${contaId},conta_destino_id.eq.${contaId}`;
  const base = () => supabase.from("transacoes").select(`${SELECT_TRANSACAO}, itens:extrato_itens(conta_id)`).or(daConta).neq("status", "cancelado");
  const maisAntigo = extratos.filter((e) => e.saldo).at(-1);
  const primeiro = maisAntigo && { ...maisAntigo, inicio: partidaDoSaldo(maisAntigo, desde) };
  const [anotadas, doPeriodo, soltos, doPrimeiro] = await Promise.all([
    conta.tipo === "cartao" && pendentes.length ? anotadasFora(supabase, contaId, somarDias(dias[0], -10), somarDias(dias.at(-1)!, 10)) : [],
    lerPaginado<ComItens>((de, ate) =>
      base()
        .gte("data", somarDias(dias[0], -10))
        .lte("data", somarDias(dias.at(-1)!, 10))
        .order("data", { ascending: false })
        .order("id")
        .range(de, ate)
        .returns<ComItens[]>(),
    ),
    base().or("status.in.(pendente,em_revisao,aprovado),data.is.null").order("criado_em", { ascending: false }).limit(1000).returns<ComItens[]>(),
    // Sem saldo inicial, dá para descobrir pelo extrato mais antigo: saldo do banco menos o que andou no período.
    !conta.saldoInicial.data && primeiro
      ? lerPaginado<{ valor_centavos: number }>((de, ate) =>
          supabase
            .from("extrato_itens")
            .select("valor_centavos")
            .eq("conta_id", contaId)
            .eq("cancelado", false)
            .gte("data", primeiro.inicio)
            .lte("data", primeiro.fim)
            .order("id")
            .range(de, ate),
        )
      : null,
  ]);
  if (soltos.error) throw new Error("Não foi possível carregar os lançamentos da conta.");
  const livres = new Map([...doPeriodo, ...soltos.data].filter((t) => !t.itens.some((i) => i.conta_id === contaId)).map((t) => [t.id, t]));
  return {
    conta,
    extratos,
    pendentes: pendentes.map(paraItem),
    conferidos: conferidos.data.map(paraItem),
    candidatos: [...[...livres.values()].map((t): CandidatoVisto => paraVista(t)), ...anotadas],
    negados,
    historico,
    gastoNoMes,
    desde,
    saldoSugerido: doPrimeiro && primeiro ? saldoNoInicio({ ...primeiro, itens: doPrimeiro.map((i) => ({ valorCentavos: Number(i.valor_centavos) })) }) : null,
  };
}

export type DadosConciliacao = NonNullable<Awaited<ReturnType<typeof conciliacaoDaConta>>>;
