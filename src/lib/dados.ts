import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { registrarErro } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import { bancosDisponiveis } from "@/lib/bancos/indice";
import { iaDisponivel } from "@/lib/ia";
import { atalhosFrequentes } from "@/lib/financas/atalhos";
import { saldoNoInicio } from "@/lib/financas/conciliacao";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { NENHUM, recorteAtivo, type Recorte } from "@/lib/financas/recorte";
import type { FormaPagamento, ModoCartao, Movimento, Origem, TipoMovimento } from "@/lib/financas/tipos";
import { COLUNAS_ANEXO, paraAnexo, type LinhaAnexo } from "@/lib/anexos-banco";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import type {
  Categoria,
  Agrupador,
  Conta,
  ContaComSaldo,
  DadosApp,
  Documento,
  Empresa,
  Extrato,
  ItemExtrato,
  Membro,
  Papel,
  Pessoa,
  PixRecebedor,
  Perfil,
  Prioridade,
  Sincronizacao,
  StatusLancamento,
  Titular,
  TransacaoVista,
} from "@/lib/tipos-app";

export type { Categoria, Conta, DadosApp, Pessoa, Perfil, TransacaoVista };

const SELECT_TRANSACAO = `id, tipo, valor_centavos, data, hora, descricao, forma_pagamento, origem, observacao,
  eh_pagamento_fatura, reembolso_de_id, conta_id, conta_destino_id, categoria_id, pessoa_id, criado_em,
  status, prioridade, responsavel_id, vencimento, centro_custo_id, empreendimento_id, conferido,
  categoria:categorias(nome, cor, icone), pessoa:pessoas(nome), conta:contas!transacoes_conta_fk(nome),
  centro:centros_custo(nome), empreendimento:empreendimentos(nome), anexos(count)`;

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

/** Lista vazia é "não tem nada"; erro do banco é outra coisa, e a tela precisa dizer isso (error.tsx, com "Tentar de novo"). */
export function semErro<T extends { error: unknown }>(r: T, onde: string): T {
  if (r.error) {
    registrarErro(onde, r.error);
    throw new Error("Não foi possível carregar os dados.");
  }
  return r;
}

/**
 * Exige login e devolve o cliente + perfil; manda para /entrar se não estiver logado.
 * Sessão + perfil + empresa atual + papel. Memorizado por requisição (cache): o layout e a página
 * pedem os mesmos dados e só uma ida ao banco acontece. Perfil e empresa vêm numa consulta só,
 * em paralelo com o papel.
 */
export const exigirUsuario = cache(async () => {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const [perfilLido, papelLido] = await Promise.all([
    u.supabase
      .from("usuarios")
      .select(
        "id, nome, modo_cartao, apagar_originais, onboarding_ok, cartao_dia_fechamento, cartao_dia_vencimento, empresa_atual_id, empresa:empresas!usuarios_empresa_atual_id_fkey(id, nome, documento, logo_url, moeda, plano_id, assinatura_status)",
      )
      .eq("id", u.id)
      .maybeSingle<Perfil & { empresa: Empresa | null }>(),
    u.supabase.rpc("papel_atual"),
  ]);
  // Sessão recusada pelo banco (PGRST3xx) volta para o login; banco fora do ar, não: a pessoa continua logada.
  if ([perfilLido, papelLido].some((r) => r.error?.code?.startsWith("PGRST3"))) redirect("/entrar");
  const { data: linha } = semErro(perfilLido, "perfil");
  const { data: papel } = semErro(papelLido, "papel");
  if (!linha) redirect("/entrar");
  // O RLS já garante que só volta a empresa de que ele é membro.
  const { empresa, ...perfil } = linha;
  if (!empresa || !papel) redirect("/entrar?erro=empresa");
  return { ...u, perfil: perfil as Perfil, empresa, papel: papel as Papel };
});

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

export const MAX_DOCUMENTOS = 500;
const REGISTROS = ["conta", "titular", "pessoa", "empreendimento"] as const;

/** Documentos da empresa (os mais novos primeiro), cada um com o seu lançamento, e o espaço usado em bytes. */
export async function listarDocumentos(supabase: Cliente, empresaId: string): Promise<{ documentos: Documento[]; usado: number }> {
  const [{ data, error }, { data: usado }] = await Promise.all([
    supabase
      .from("anexos")
      .select(
        `${COLUNAS_ANEXO}, transacao:transacoes(${SELECT_TRANSACAO}), conta:contas(id, nome), titular:titulares(id, nome), pessoa:pessoas(id, nome), empreendimento:empreendimentos(id, nome)`,
      )
      .order("criado_em", { ascending: false })
      .order("id")
      .limit(MAX_DOCUMENTOS)
      .returns<(LinhaAnexo & { transacao: LinhaTransacao | null } & Record<(typeof REGISTROS)[number], { id: string; nome: string } | null>)[]>(),
    supabase.rpc("espaco_anexos", { p_empresa: empresaId }),
  ]);
  if (error) throw new Error("Não foi possível carregar os documentos.");
  const registro = (l: (typeof data)[number]): Documento["registro"] => {
    const tipo = REGISTROS.find((r) => l[r]);
    return tipo ? { tipo, ...l[tipo]! } : null;
  };
  return {
    documentos: data.map((l) => ({ ...paraAnexo(l), registro: registro(l), transacao: l.transacao ? paraVista(l.transacao) : null })),
    usado: Number(usado ?? 0),
  };
}

type LinhaSaldo = {
  conta_id: string;
  saldo: number;
  movimentos: number;
  banco_saldo: number | null;
  banco_data: string | null;
  saldo_no_dia_do_banco: number | null;
  a_conferir: number;
};

/** Contas ativas com o saldo de hoje (ou de outra data). Com contaId, só ela (mesmo arquivada). */
export async function saldosDasContas(supabase: Cliente, contaId?: string, opcoes: { arquivadas?: boolean; data?: string } = {}): Promise<ContaComSaldo[]> {
  const q = supabase.from("contas").select("id, nome, tipo, titular_id, saldo_inicial_centavos, saldo_inicial_data").order("criado_em");
  const [contas, saldos] = await Promise.all([
    contaId ? q.eq("id", contaId) : opcoes.arquivadas ? q : q.eq("arquivada", false),
    supabase.rpc("saldos_das_contas", { p_hoje: opcoes.data ?? hojeISO() }).returns<LinhaSaldo[]>(),
  ]);
  if (contas.error || saldos.error) {
    registrarErro("saldo das contas", contas.error ?? saldos.error);
    throw new Error("Não foi possível calcular o saldo das contas.");
  }
  const porConta = new Map((saldos.data as LinhaSaldo[]).map((s) => [s.conta_id, s]));
  return contas.data.map((c) => {
    const s = porConta.get(c.id);
    return {
      id: c.id,
      nome: c.nome,
      tipo: c.tipo,
      titularId: c.titular_id,
      saldo: Number(s?.saldo ?? 0),
      movimentos: Number(s?.movimentos ?? 0),
      saldoInicial: { centavos: Number(c.saldo_inicial_centavos), data: c.saldo_inicial_data },
      banco: s?.banco_data ? { saldo: Number(s.banco_saldo), data: s.banco_data, saldoNoDia: Number(s.saldo_no_dia_do_banco) } : null,
      aConferir: Number(s?.a_conferir ?? 0),
    };
  });
}

type LinhaItem = { id: string; data: string; valor_centavos: number; descricao: string; ignorado: boolean; transacao?: LinhaTransacao | null };
const paraItem = (l: LinhaItem): ItemExtrato => ({
  id: l.id,
  data: l.data,
  valorCentavos: Number(l.valor_centavos),
  descricao: l.descricao,
  ignorado: l.ignorado,
  transacao: l.transacao ? paraVista(l.transacao) : null,
});

/** Lê tudo em páginas de 1000 (o máximo que o PostgREST devolve por vez). */
export async function lerPaginado<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error || !data) {
      registrarErro("leitura em páginas", error);
      throw new Error("Não foi possível carregar os dados.");
    }
    todas.push(...data);
    if (data.length < 1000) return todas;
  }
}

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

export async function conciliacaoDaConta(supabase: Cliente, contaId: string) {
  const [[conta], extratosDb, pendentes, conferidos, rejeicoes, historico] = await Promise.all([
    saldosDasContas(supabase, contaId),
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
  ]);
  if (!conta) return null;
  if (extratosDb.error || conferidos.error) throw new Error("Não foi possível carregar o extrato.");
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
  const negados = rejeicoes.map((r) => `${r.item_id}|${r.transacao_id}`);
  if (!ultimo) return { conta, extratos, pendentes: [], conferidos: [], candidatos: [], negados, historico, saldoSugerido: null };

  // Lançamentos desta conta que ainda não fecharam com o banco: os do período e os em aberto ou sem data.
  type ComItens = LinhaTransacao & { itens: { conta_id: string }[] };
  const dias = [ultimo.inicio, ultimo.fim, ...pendentes.map((p) => p.data)].sort();
  const daConta = `conta_id.eq.${contaId},conta_destino_id.eq.${contaId}`;
  const base = () => supabase.from("transacoes").select(`${SELECT_TRANSACAO}, itens:extrato_itens(conta_id)`).or(daConta).neq("status", "cancelado");
  const primeiro = extratos.filter((e) => e.saldo).at(-1);
  const [doPeriodo, soltos, doPrimeiro] = await Promise.all([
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
    candidatos: [...livres.values()].map(paraVista),
    negados,
    historico,
    saldoSugerido: doPrimeiro && primeiro ? saldoNoInicio({ ...primeiro, itens: doPrimeiro.map((i) => ({ valorCentavos: Number(i.valor_centavos) })) }) : null,
  };
}

export type DadosConciliacao = NonNullable<Awaited<ReturnType<typeof conciliacaoDaConta>>>;

export async function listarRegras(supabase: Cliente): Promise<RegraCategorizacao[]> {
  const { data } = semErro(
    await supabase
      .from("regras_categorizacao")
      .select("padrao, categoria:categorias(nome)")
      .returns<{ padrao: string; categoria: { nome: string } | null }[]>(),
    "regras",
  );
  return (data ?? []).filter((r) => r.categoria).map((r) => ({ padrao: r.padrao, categoria: r.categoria!.nome }));
}

export async function listarCategorias(supabase: Cliente, incluirArquivadas = false): Promise<Categoria[]> {
  let q = supabase.from("categorias").select("id, nome, cor, icone, arquivada").order("ordem").order("nome");
  if (!incluirArquivadas) q = q.eq("arquivada", false);
  const { data } = semErro(await q, "categorias");
  return (data ?? []).map((c) => ({ ...c, usos: 0 }));
}

/** Tudo o que o "casco" do site precisa: header, modal de adicionar, ⌘K. */
export async function carregarDadosApp(): Promise<DadosApp> {
  const { supabase, perfil, email, empresa, papel, id } = await exigirUsuario();
  const [cats, pessoas, contas, regras, usos, equipe, minhas, centros, empreendimentos, revisao, meus, espera, pix, vencidos, titulares] = await Promise.all([
    listarCategorias(supabase),
    supabase.from("pessoas").select("id, nome, tipo").eq("arquivada", false).order("nome"),
    supabase.from("contas").select("id, nome, tipo, titularId:titular_id").eq("arquivada", false).order("criado_em"),
    listarRegras(supabase),
    supabase
      .from("transacoes")
      .select("descricao, tipo, valor_centavos, categoria_id")
      .neq("status", "cancelado")
      .order("criado_em", { ascending: false })
      .limit(500),
    listarEquipe(supabase, empresa.id, id),
    supabase.from("membros").select("papel, empresa:empresas(id, nome)").eq("usuario_id", id),
    supabase.from("centros_custo").select("id, nome, codigo, arquivado").order("nome"),
    supabase.from("empreendimentos").select("id, nome, codigo, arquivado").order("nome"),
    supabase.from("transacoes").select("id", { count: "exact", head: true }).in("status", ["pendente", "em_revisao"]),
    supabase.from("transacoes").select("id", { count: "exact", head: true }).eq("responsavel_id", id).in("status", ["pendente", "em_revisao", "aprovado"]),
    supabase.from("transacoes").select("id", { count: "exact", head: true }).is("data", null).neq("status", "cancelado"),
    supabase.from("pix_recebedor").select("chave, nome, cidade").eq("usuario_id", id).maybeSingle(),
    supabase.from("transacoes").select("id", { count: "exact", head: true }).lt("vencimento", hojeISO()).in("status", ["pendente", "em_revisao", "aprovado"]),
    supabase.from("titulares").select("id, nome, tipo, arquivado").order("nome"),
  ]);
  for (const r of [pessoas, contas, minhas, centros, empreendimentos, revisao, meus, espera, pix, vencidos, titulares]) semErro(r, "dados do site");
  // Só ordena sugestões e atalhos: sem isso o site funciona.
  if (usos.error) registrarErro("atalhos", usos.error);
  const contagem = new Map<string, number>();
  (usos.data ?? []).forEach((u) => u.categoria_id && contagem.set(u.categoria_id, (contagem.get(u.categoria_id) ?? 0) + 1));
  return {
    perfil,
    email,
    empresa,
    papel,
    equipe,
    empresas: ((minhas.data ?? []) as unknown as { papel: Papel; empresa: { id: string; nome: string } | null }[])
      .filter((m) => m.empresa)
      .map((m) => ({ id: m.empresa!.id, nome: m.empresa!.nome, papel: m.papel }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    centrosCusto: (centros.data ?? []) as Agrupador[],
    empreendimentos: (empreendimentos.data ?? []) as Agrupador[],
    contagens: { revisao: revisao.count ?? 0, meus: meus.count ?? 0, espera: espera.count ?? 0, vencidos: vencidos.count ?? 0 },
    categorias: cats.map((c) => ({ ...c, usos: contagem.get(c.id) ?? 0 })),
    pessoas: (pessoas.data ?? []) as Pessoa[],
    contas: (contas.data ?? []) as Conta[],
    titulares: (titulares.data ?? []) as Titular[],
    regras,
    atalhos: atalhosFrequentes(usos.data ?? []),
    pix: (pix.data as PixRecebedor | null) ?? null,
    bancos: bancosDisponiveis(),
    ia: iaDisponivel(),
  };
}

/** Nome do que está filtrado em Início e Relatórios ("Obra Vila Nova · Marketing"); null sem filtro. */
export async function rotuloDoRecorte(supabase: Cliente, r: Recorte): Promise<string | null> {
  if (!recorteAtivo(r)) return null;
  const nome = async (tabela: "empreendimentos" | "centros_custo" | "contas", id: string | null, vazio: string) => {
    if (!id) return null;
    if (id === NENHUM) return vazio;
    const { data, error } = await supabase.from(tabela).select("nome").eq("id", id).maybeSingle<{ nome: string }>();
    if (error) registrarErro("nome do filtro", error);
    return data?.nome ?? "filtro desconhecido";
  };
  const nomes = await Promise.all([
    nome("empreendimentos", r.empreendimento, "Sem empreendimento"),
    nome("centros_custo", r.centro, "Sem centro de custo"),
    nome("contas", r.conta, "Sem conta"),
  ]);
  return nomes.filter(Boolean).join(" · ");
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
  /** Dia do mês cadastrado: 31 continua 31 depois de passar por fevereiro. */
  dia: number | null;
  ativa: boolean;
  categoriaId: string | null;
}

export async function listarRecorrencias(supabase: Cliente): Promise<RecorrenciaVista[]> {
  const { data } = semErro(
    await supabase.from("recorrencias").select("id, descricao, tipo, valor_centavos, frequencia, proxima_data, dia, ativa, categoria_id").order("proxima_data"),
    "recorrências",
  );
  return (data ?? []).map((r) => ({
    id: r.id,
    descricao: r.descricao,
    tipo: r.tipo,
    valorCentavos: Number(r.valor_centavos),
    frequencia: r.frequencia,
    proximaData: r.proxima_data,
    dia: r.dia,
    ativa: r.ativa,
    categoriaId: r.categoria_id,
  }));
}

/** Membros da empresa com nome (ordem: você primeiro, depois por nome). */
export async function listarEquipe(supabase: Cliente, empresaId: string, eu: string): Promise<Membro[]> {
  const { data } = semErro(
    await supabase
      .from("membros")
      .select("usuario_id, papel, cargo, usuario:usuarios(nome)")
      .eq("empresa_id", empresaId)
      .returns<{ usuario_id: string; papel: Papel; cargo: string | null; usuario: { nome: string | null } | null }[]>(),
    "equipe",
  );
  return (data ?? [])
    .map((m) => ({ id: m.usuario_id, nome: m.usuario?.nome || "Sem nome", papel: m.papel, cargo: m.cargo, eu: m.usuario_id === eu }))
    .sort((a, b) => Number(b.eu) - Number(a.eu) || a.nome.localeCompare(b.nome, "pt-BR"));
}
