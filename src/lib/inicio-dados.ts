import { io } from "next/cache";
import "server-only";
import {
  exigirComDados,
  listarRecorrencias,
  rotuloDoRecorte,
  saldosDasContas,
  semErro,
  transacoesDaFila,
  transacoesDoPeriodo,
  transacoesSemData,
} from "@/lib/dados";
import { fraseComparacaoSaldo, previsaoDoMes, ritmoDoMes } from "@/lib/financas/analise";
import { calcularResumo, contaComoSaida, filtrarPeriodo, riscoCartaoEmDobro } from "@/lib/financas/calculos";
import { compararCategorias } from "@/lib/financas/comparativo";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { gastoDoDiaADia, montarHorizonte } from "@/lib/financas/horizonte";
import { deslocarMes, mesmoDiaEm, limitesDoMes, mesSelecionado } from "@/lib/financas/periodo";
import { projetarMes } from "@/lib/financas/projecao";
import { lerRecorte, noRecorte, recorteAtivo } from "@/lib/financas/recorte";
import { montarTarefas } from "@/lib/financas/tarefas";
import type { TransacaoVista } from "@/lib/tipos-app";
import type { MetaDoMes } from "@/components/inicio/MetasDoMes";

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
    dados: [comCanceladas, esperaTodas, recorrencias, total, abertosTodos, metasDb, catsDb, rotuloFiltro, contas],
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
  const rAnt = anteriores[0].movs.length
    ? calcularResumo(filtrarPeriodo(anteriores[0].movs, `${anteriores[0].mes}-01`, ateNoAnterior ?? "9999-12-31"), modo)
    : null;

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
    projecao = projetarMes({
      mes,
      hoje,
      saldoAteDia,
      gastoAindaPrevisto: previsao ? previsao.gastoPrevisto - previsao.gastoAteHoje : 0,
      recorrencias,
      emAberto: abertos.filter((t) => !(t.data && t.data <= hoje)), // com data até hoje, já está no saldo
    });
    const gastos = todas.filter((t) => t.status === "pago" && contaComoSaida(t, modo) && t.data! <= hoje && t.data! > somarDias(hoje, -90));
    const primeiro = gastos.reduce((m, t) => (t.data! < m ? t.data! : m), hoje);
    const dias = Math.round((Date.parse(hoje) - Date.parse(primeiro)) / 86_400_000) + 1;
    const gastoPorDia = gastoDoDiaADia(gastos, recorrencias, dias);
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

  const catPorId = new Map((catsDb.data ?? []).map((c) => [c.id as string, c as { nome: string; cor: string }]));
  const metas: MetaDoMes[] = (filtrado ? [] : (metasDb.data ?? [])).map((m) => {
    const cat = m.categoria_id ? catPorId.get(m.categoria_id) : undefined;
    const tipo = m.tipo as MetaDoMes["tipo"];
    return {
      id: m.id,
      nome: m.nome ?? (tipo === "limite_categoria" ? (cat?.nome ?? "Categoria") : tipo === "guardar" ? "Guardar no mês" : "Investir no mês"),
      tipo,
      valorCentavos: Number(m.valor_centavos),
      atual: tipo === "limite_categoria" ? (r.porCategoria.find((c) => c.categoria === cat?.nome)?.total ?? 0) : tipo === "investir" ? r.investido : r.saldo,
      cor: cat?.cor ?? null,
    };
  });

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
    vazio: !filtrado && doMes.length === 0 && naEspera.length === 0 && abertos.length === 0,
    resumo: r,
    comparacao: fraseComparacaoSaldo(r.saldo, rAnt?.saldo ?? null, deslocarMes(mes, -1), ateNoAnterior),
    subiu: rAnt ? r.saldo >= rAnt.saldo : true,
    top: top.map((c) => ({ ...c, cor: cores.get(c.categoria) ?? "var(--texto-3)", comparacao: comparacoes.get(c.categoria) ?? null })),
    risco: riscoCartaoEmDobro(doMes, modo),
    aPagar: soma(abertos.filter((t) => t.tipo === "saida" || t.tipo === "investimento")),
    aReceber: soma(abertos.filter((t) => t.tipo === "entrada")),
    aprovar: abertos.filter((t) => t.status === "pendente" || t.status === "em_revisao").length,
    semCategoria: [...doMes, ...naEspera].filter((t) => t.tipo === "saida" && !t.categoriaId && !t.ehPagamentoFatura).length,
    tarefas: montarTarefas({
      hoje,
      dias: DIAS_TAREFAS,
      emAberto: abertos,
      naEspera,
      recorrencias: filtrado ? [] : recorrencias,
      diaDaFatura: filtrado ? null : perfil.cartao_dia_vencimento,
    }),
    saldoContas,
    nomesContas: comSaldo.map((c) => c.nome),
    projecao,
    horizonte,
    metas,
  };
}
