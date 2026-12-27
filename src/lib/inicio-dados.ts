import { io } from "next/cache";
import "server-only";
import {
  exigirComDados,
  listarCofrinhos,
  listarRecorrencias,
  rotuloDoRecorte,
  saldosDasContas,
  semErro,
  transacoesDaFila,
  transacoesDoPeriodo,
  transacoesSemData,
} from "@/lib/dados";
import { fraseComparacaoSaldo, previsaoDoMes, ritmoDoMes } from "@/lib/financas/analise";
import { calcularResumo, filtrarPeriodo, riscoCartaoEmDobro } from "@/lib/financas/calculos";
import { compararCategorias } from "@/lib/financas/comparativo";
import { hojeISO } from "@/lib/financas/datas";
import { gastoHabitual } from "@/lib/financas/gasto-habitual";
import { montarHorizonte } from "@/lib/financas/horizonte";
import { deslocarMes, mesmoDiaEm, limitesDoMes, mesSelecionado } from "@/lib/financas/periodo";
import { projetarMes } from "@/lib/financas/projecao";
import { lerRecorte, noRecorte, recorteAtivo } from "@/lib/financas/recorte";
import { montarTarefas } from "@/lib/financas/tarefas";
import type { TransacaoVista } from "@/lib/tipos-app";
import { metasDoMes } from "@/lib/financas/metas";

const DIAS_TAREFAS = 15;
const DIAS_HORIZONTE = 90;

/** Tudo o que a Visão geral mostra, já calculado. */
export async function carregarInicio(sp: Record<string, string | string[] | undefined>) {
  await io(); // o relógio só vale depois daqui: a partir deste ponto roda a cada visita
  const hoje = hojeISO();
  const mes = mesSelecionado(sp.mes, hoje);
  const ehMesAtual = mes === hoje.slice(0, 7);
  const recorte = lerRecorte(sp);
  const filtrado = recorteAtivo(recorte);
  const { inicio, fim } = limitesDoMes(mes);

  const {
    empresa,
    perfil,
    dados: [comCanceladas, esperaTodas, recorrencias, total, abertosTodos, metasDb, catsDb, rotuloFiltro, contas, doBanco, cofrinhos],
  } = await exigirComDados(({ supabase, id }) =>
    Promise.all([
      transacoesDoPeriodo(supabase, `${deslocarMes(mes, -3)}-01`, fim),
      transacoesSemData(supabase),
      listarRecorrencias(supabase),
      supabase.from("transacoes").select("id", { count: "exact", head: true }),
      transacoesDaFila(supabase, "abertos", id),
      supabase.from("metas").select("id, nome, tipo, categoria_id, valor_centavos").order("criado_em"),
      supabase.from("categorias").select("id, nome, cor"),
      rotuloDoRecorte(supabase, recorte),
      filtrado ? [] : saldosDasContas(supabase).catch(() => []), // sem o saldo das contas, o horizonte parte do saldo do mês
      supabase.from("extrato_itens").select("id", { count: "exact", head: true }).is("transacao_id", null).eq("ignorado", false).eq("cancelado", false),
      filtrado ? [] : listarCofrinhos(supabase).catch(() => []), // é um extra: sem ele, o resto da tela continua
    ]),
  );
  const modo = perfil.modo_cartao;
  for (const x of [total, metasDb, catsDb]) semErro(x, "visão geral");

  const abertos = abertosTodos.filter((t) => noRecorte(t, recorte));
  const naEspera = esperaTodas.filter((t) => noRecorte(t, recorte));
  // Lançamento cancelado não entra em nenhum total.
  const todas = comCanceladas.filter((t) => t.status !== "cancelado" && noRecorte(t, recorte));
  const doPeriodo = (de: string, ate: string) => filtrarPeriodo(todas, de, ate) as TransacaoVista[];
  const doMes = doPeriodo(inicio, fim);
  const r = calcularResumo(doMes, modo);

  const anteriores = [1, 2, 3].map((n) => {
    const m = deslocarMes(mes, -n);
    const l = limitesDoMes(m);
    return { mes: m, movs: doPeriodo(l.inicio, l.fim) };
  });
  // No mês corrente, o anterior vale só até o mesmo dia: comparar 5 dias com 30 não diz nada.
  const ateNoAnterior = ehMesAtual && hoje < fim ? mesmoDiaEm(anteriores[0].mes, hoje) : null;
  const movsAnt = filtrarPeriodo(anteriores[0].movs, `${anteriores[0].mes}-01`, ateNoAnterior ?? "9999-12-31");
  const rAnt = movsAnt.length ? calcularResumo(movsAnt, modo) : null;

  // Cada categoria contra a média dos 3 meses anteriores; no mês corrente, só até o mesmo dia (comparação justa).
  const top = r.porCategoria.slice(0, 4);
  const comparacoes = compararCategorias(
    top,
    anteriores.map(({ mes: m, movs }) => {
      const l = limitesDoMes(m);
      const corte = ehMesAtual ? mesmoDiaEm(m, hoje) : l.fim;
      return calcularResumo(filtrarPeriodo(movs, l.inicio, corte), modo).porCategoria;
    }),
  );
  const cores = new Map(doMes.filter((t) => t.categoria).map((t) => [t.categoria!, t.categoriaCor ?? "var(--texto-3)"]));

  // Contas fixas, metas e previsões são da empresa toda: com filtro, ficam de fora. E só fazem sentido no mês corrente.
  const previsoes = ehMesAtual && !filtrado;
  const comSaldo = contas.filter((c) => c.saldoInicial.data && (c.tipo === "corrente" || c.tipo === "carteira"));
  const saldoContas = comSaldo.length ? comSaldo.reduce((s, c) => s + c.saldo, 0) : null;
  let projecao: ReturnType<typeof projetarMes> = null;
  let horizonte: { dias: ReturnType<typeof montarHorizonte>; origem: "contas" | "mes"; gastoPorDia: number } | null = null;
  if (previsoes) {
    const ritmo = ritmoDoMes(doMes, mes, anteriores, hoje, modo);
    const previsao = previsaoDoMes(ritmo, mes, r.saldo);
    const saldoAteDia = Array.from(
      { length: Number(hoje.slice(8)) },
      (_, i) => calcularResumo(filtrarPeriodo(doMes, inicio, `${mes}-${String(i + 1).padStart(2, "0")}`), modo).saldo,
    );
    const gastoPorDia = gastoHabitual(todas, recorrencias, hoje, modo);
    projecao = projetarMes({
      mes,
      hoje,
      saldoAteDia,
      gastoAindaPrevisto: previsao ? previsao.gastoPrevisto - previsao.gastoAteHoje : 0,
      gastoHabitual: gastoPorDia,
      recorrencias,
      emAberto: abertos.filter((t) => !(t.data && t.data <= hoje)), // com data até hoje, já está no saldo
    });
    horizonte = {
      dias: montarHorizonte({
        hoje,
        dias: DIAS_HORIZONTE,
        saldo: saldoContas ?? saldoAteDia[saldoAteDia.length - 1],
        emAberto: abertos,
        recorrencias,
        gastoPorDia,
      }),
      origem: saldoContas === null ? "mes" : "contas",
      gastoPorDia,
    };
  }

  // Sem saldo de conta e sem nada que entrou ou vai entrar no mês, a previsão partiria do zero e diria que o dinheiro já acabou.
  if (saldoContas === null && r.entradas === 0 && !projecao?.aReceber) {
    horizonte = null;
    if (!doMes.length && !projecao?.aPagar) projecao = null;
  }

  const metas = metasDoMes(filtrado ? [] : (metasDb.data ?? []), catsDb.data ?? [], r);

  const tarefas = montarTarefas({
    hoje,
    dias: DIAS_TAREFAS,
    emAberto: abertos,
    naEspera,
    recorrencias: filtrado ? [] : recorrencias,
    diaDaFatura: filtrado ? null : perfil.cartao_dia_vencimento,
  });
  const conferirBanco = previsoes ? (doBanco.count ?? 0) : 0;
  // Nos primeiros dias o mês ainda está vazio: vale lembrar como fechou o último que teve lançamento.
  const ultimo = ehMesAtual && !doMes.length ? anteriores.find((a) => a.movs.length) : undefined;

  const soma = (l: TransacaoVista[]) => l.reduce((s, t) => s + t.valorCentavos, 0);
  return {
    hoje,
    mes,
    ehMesAtual,
    empresa,
    modo,
    recorte,
    filtrado,
    rotuloFiltro,
    nuncaLancou: (total.count ?? 0) === 0,
    doMes,
    // Com algo a conferir ou a pagar, a página aparece mesmo num mês sem nenhum lançamento.
    vazio: !filtrado && ![doMes, naEspera, abertos, tarefas].some((l) => l.length) && !conferirBanco,
    ultimoMes: ultimo ? { mes: ultimo.mes, saldo: calcularResumo(ultimo.movs, modo).saldo } : null,
    resumo: r,
    comparacao: fraseComparacaoSaldo(r.saldo, rAnt?.saldo ?? null, deslocarMes(mes, -1), ateNoAnterior),
    subiu: rAnt ? r.saldo >= rAnt.saldo : true,
    top: top.map((c) => ({ ...c, cor: cores.get(c.categoria) ?? "var(--texto-3)", comparacao: comparacoes.get(c.categoria) ?? null })),
    risco: riscoCartaoEmDobro(doMes, modo),
    aPagar: soma(abertos.filter((t) => t.tipo === "saida" || t.tipo === "investimento")),
    aReceber: soma(abertos.filter((t) => t.tipo === "entrada")),
    aprovar: abertos.filter((t) => t.status === "pendente" || t.status === "em_revisao").length,
    /** Movimentações do banco à espera na Conciliação */
    conferirBanco,
    semCategoria: [...doMes, ...naEspera].filter((t) => t.tipo === "saida" && !t.categoriaId && !t.ehPagamentoFatura).length,
    tarefas,
    saldoContas,
    nomesContas: comSaldo.map((c) => c.nome),
    projecao,
    horizonte,
    metas,
    cofrinhos: cofrinhos.filter((c) => !c.arquivado),
  };
}
