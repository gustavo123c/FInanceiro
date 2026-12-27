import "server-only";
import { io } from "next/cache";
import { exigirComDados, listarRecorrencias, rotuloDoRecorte, transacoesDoPeriodo } from "@/lib/dados";
import { lerRecorte, noRecorte, recorteAtivo } from "@/lib/financas/recorte";
import { detetiveDeAssinaturas } from "@/lib/financas/assinaturas";
import { calcularResumo, filtrarPeriodo, totaisPorPessoa } from "@/lib/financas/calculos";
import { compararCategorias, gastoPorDia, gerarInsights, resumoPorMes, ritmoDoMes } from "@/lib/financas/analise";
import { hojeISO } from "@/lib/financas/datas";
import {
  PERIODOS,
  deslocarMes,
  intervaloAnterior,
  intervaloDoPeriodo,
  limitesDoMes,
  mesSelecionado,
  nomeMes,
  rotuloMes,
  type Periodo,
} from "@/lib/financas/periodo";
import type { TransacaoVista } from "@/lib/tipos-app";

const ehPeriodo = (v: unknown): v is Periodo => PERIODOS.some((p) => p.valor === v);
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** Tudo o que o Resumo do mês mostra, já calculado. */
export async function carregarResumo(sp: Record<string, string | string[] | undefined>) {
  await io(); // o relógio só vale depois daqui: a partir deste ponto roda a cada visita
  const hoje = hojeISO();
  const mes = mesSelecionado(sp.mes, hoje);
  const periodo: Periodo = ehPeriodo(sp.periodo) ? sp.periodo : "mes";
  const de = typeof sp.de === "string" ? sp.de : undefined;
  const ate = typeof sp.ate === "string" ? sp.ate : undefined;
  const recorte = lerRecorte(sp);
  const filtrado = recorteAtivo(recorte);

  const atual = intervaloDoPeriodo(periodo, mes, de, ate);
  const anterior = intervaloAnterior(atual, hoje);
  const mesesBarras =
    atual.meses.length >= 6 ? atual.meses.slice(-12) : Array.from({ length: 6 }, (_, i) => deslocarMes(atual.meses[atual.meses.length - 1], i - 5));
  const inicioBusca = [anterior.inicio, `${mesesBarras[0]}-01`].sort()[0];
  // O detetive olha sempre os últimos 6 meses até hoje, qualquer que seja o período escolhido.
  const inicioDetetive = `${deslocarMes(hoje.slice(0, 7), -6)}-01`;
  const {
    perfil: { modo_cartao: modo },
    empresa,
    dados: [comCanceladas, recorrencias, rotuloFiltro],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      transacoesDoPeriodo(supabase, [inicioBusca, inicioDetetive].sort()[0], [atual.fim, hoje].sort()[1]),
      listarRecorrencias(supabase),
      rotuloDoRecorte(supabase, recorte),
    ]),
  );
  const todas = comCanceladas.filter((t) => t.status !== "cancelado" && noRecorte(t, recorte));
  // Assinaturas e contas fixas são da empresa toda: não fazem sentido dentro de um filtro.
  const detetive = filtrado ? null : detetiveDeAssinaturas(todas, recorrencias, hoje);
  const doAtual = filtrarPeriodo(todas, atual.inicio, atual.fim) as TransacaoVista[];
  const doAnterior = filtrarPeriodo(todas, anterior.inicio, anterior.fim) as TransacaoVista[];

  const r = calcularResumo(doAtual, modo);
  const ra = calcularResumo(doAnterior, modo);
  const rotuloAnt =
    periodo === "mes" ? `${nomeMes(anterior.meses[0])}${anterior.ate ? ` até o dia ${Number(anterior.ate.slice(8))}` : ""}` : "o período anterior";
  const categorias = compararCategorias(r, ra);
  const cores = new Map(todas.filter((t) => t.categoria).map((t) => [t.categoria!, t.categoriaCor ?? "var(--texto-3)"]));
  const pessoas = totaisPorPessoa(doAtual).slice(0, 6);
  const insights = gerarInsights(doAtual, doAnterior, modo, rotuloAnt);
  const todosOsMeses = resumoPorMes(todas, mesesBarras, modo);
  // Antes do primeiro lançamento não havia nada para mostrar: o gráfico começa nele.
  const mensal = todosOsMeses.slice(
    Math.max(
      0,
      todosOsMeses.findIndex((m) => m.entradas || m.saidas || m.investido),
    ),
  );
  const ritmo =
    periodo === "mes"
      ? ritmoDoMes(
          doAtual,
          mes,
          [1, 2, 3].map((n) => {
            const m = deslocarMes(mes, -n);
            const l = limitesDoMes(m);
            return { mes: m, movs: filtrarPeriodo(todas, l.inicio, l.fim) };
          }),
          hoje,
          modo,
        )
      : null;
  const semNada = doAtual.length === 0;
  // Sem nada antes, não há o que comparar: diz isso uma vez, no alto, e não em cada número.
  const temAnterior = doAnterior.length > 0;
  // De um mês vazio, um toque leva ao último mês com lançamentos.
  const ultimoMes = semNada
    ? todas.reduce<string | null>((m, t) => (t.data && t.data < atual.inicio && t.data.slice(0, 7) > (m ?? "") ? t.data.slice(0, 7) : m), null)
    : null;

  const dias = atual.meses
    .flatMap((m) => {
      const g = gastoPorDia(doAtual, m, modo);
      return g.map((gasto, i) => ({ data: `${m}-${String(i + 1).padStart(2, "0")}`, gasto }));
    })
    .filter((d) => d.data >= atual.inicio && d.data <= atual.fim);

  const tituloPeriodo =
    periodo === "mes"
      ? rotuloMes(mes)
      : periodo === "personalizado" && atual.inicio === de
        ? `${dataBR(atual.inicio)} a ${dataBR(atual.fim)}`
        : `${rotuloMes(atual.meses[0])} a ${rotuloMes(atual.meses[atual.meses.length - 1])}`;

  return {
    mes,
    periodo,
    recorte,
    filtrado,
    atual,
    hoje,
    modo,
    empresa,
    rotuloFiltro,
    detetive,
    doAtual,
    r,
    ra,
    rotuloAnt,
    categorias,
    cores,
    pessoas,
    insights,
    mensal,
    ritmo,
    semNada,
    temAnterior,
    ultimoMes,
    dias,
    tituloPeriodo,
  };
}
