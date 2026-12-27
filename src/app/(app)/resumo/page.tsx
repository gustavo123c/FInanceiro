import { io } from "next/cache";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { exigirComDados, listarRecorrencias, rotuloDoRecorte, transacoesDoPeriodo } from "@/lib/dados";
import { lerRecorte, noRecorte, paramsDoRecorte, recorteAtivo } from "@/lib/financas/recorte";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { ResultadoPorGrupo } from "@/components/ResultadoPorGrupo";
import { detetiveDeAssinaturas } from "@/lib/financas/assinaturas";
import { CartaoAssinaturas } from "@/components/inicio/Detetive";
import { BotaoAdicionar } from "@/components/inicio/Interativos";
import { calcularResumo, filtrarPeriodo, totaisPorPessoa } from "@/lib/financas/calculos";
import { compararCategorias, fraseRitmo, gastoPorDia, gerarInsights, resumoPorMes, ritmoDoMes, taxaDeEconomia } from "@/lib/financas/analise";
import { hojeISO } from "@/lib/financas/datas";
import { formatarBRL, variacaoPercentual } from "@/lib/financas/dinheiro";
import {
  PERIODOS,
  deslocarMes,
  diasNoMes,
  intervaloAnterior,
  intervaloDoPeriodo,
  limitesDoMes,
  mesSelecionado,
  nomeMes,
  rotuloMes,
  type Periodo,
} from "@/lib/financas/periodo";
import type { TransacaoVista } from "@/lib/tipos-app";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { GraficoMensal } from "@/components/graficos/GraficoMensal";
import { GraficoRitmo } from "@/components/graficos/GraficoRitmo";
import { Calendario } from "@/components/graficos/Calendario";
import { RoscaCategorias } from "@/components/graficos/RoscaCategorias";

export const metadata: Metadata = { title: "Resumo do mês" };

const ehPeriodo = (v: unknown): v is Periodo => PERIODOS.some((p) => p.valor === v);
const pct = (f: number) => `${Math.round(f * 100)}%`;
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** Quanto mudou. Com o que se compara está dito uma vez só, no alto da página. */
function Variacao({ atual, anterior, bomSubir }: { atual: number; anterior: number; bomSubir?: boolean }) {
  const v = variacaoPercentual(atual, anterior);
  if (v === null) return <p className="text-texto-3 mt-1 text-[13px]">sem comparação</p>;
  const cor = v === 0 ? "text-texto-3" : bomSubir && v > 0 ? "text-entrada" : "text-texto-2";
  return (
    <p className={`tabular mt-1 text-[13px] ${cor}`}>
      <span aria-hidden>{v > 0 ? "▲" : v < 0 ? "▼" : "="}</span> <span className="sr-only">{v > 0 ? "subiu" : v < 0 ? "caiu" : "igual,"}</span> {Math.abs(v)}%
    </p>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/resumo">["searchParams"] }) {
  const sp = await searchParams;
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
  const taxa = taxaDeEconomia(r);
  const taxaAnt = taxaDeEconomia(ra);
  const rotuloAnt =
    periodo === "mes" ? `${nomeMes(anterior.meses[0])}${anterior.ate ? ` até o dia ${Number(anterior.ate.slice(8))}` : ""}` : "o período anterior";
  const categorias = compararCategorias(r, ra);
  const cores = new Map(todas.filter((t) => t.categoria).map((t) => [t.categoria!, t.categoriaCor ?? "var(--texto-3)"]));
  const pessoas = totaisPorPessoa(doAtual).slice(0, 6);
  const insights = gerarInsights(doAtual, doAnterior, modo, rotuloAnt);
  const mensal = resumoPorMes(todas, mesesBarras, modo);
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
  const maxCat = Math.max(1, ...categorias.map((c) => c.total));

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
  const link = (p: Periodo, extra?: Record<string, string>) => {
    const q = new URLSearchParams(paramsDoRecorte(recorte));
    if (typeof sp.mes === "string") q.set("mes", sp.mes);
    if (p !== "mes") q.set("periodo", p);
    if (p === "personalizado" && extra) {
      q.set("de", atual.inicio);
      q.set("ate", atual.fim);
    }
    Object.entries(extra ?? {}).forEach(([k, v]) => q.set(k, v));
    const s = q.toString();
    return `/resumo${s ? `?${s}` : ""}`;
  };
  const paramMes = [typeof sp.mes === "string" ? `mes=${sp.mes}` : "", paramsDoRecorte(recorte)]
    .filter(Boolean)
    .map((x) => `${x}&`)
    .join("");

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 md:items-end md:gap-4">
        <div>
          <h1 className="titulo-pagina">Resumo do mês</h1>
          <p className="text-texto-2 text-[13px]">
            {empresa.nome} · {tituloPeriodo}
            {rotuloFiltro && <b className="text-texto font-medium"> · {rotuloFiltro}</b>}
          </p>
          <p className="text-texto-3 text-[13px]">{temAnterior ? `Comparado com ${rotuloAnt}` : "Ainda não há período anterior para comparar"}</p>
        </div>
        <div className="nao-imprimir flex gap-2">
          <BotaoImprimir />
        </div>
      </div>
      <div className="nao-imprimir flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <nav aria-label="Período" className="trilho -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:px-0">
          {PERIODOS.map((p) => (
            <Link
              key={p.valor}
              href={link(p.valor)}
              scroll={false}
              className="chip"
              data-ativo={periodo === p.valor}
              aria-current={periodo === p.valor ? "true" : undefined}
            >
              {p.rotulo}
            </Link>
          ))}
        </nav>
        <FiltroRecorte className="-mx-4 px-4 md:mx-0 md:px-0" />
      </div>

      {periodo === "personalizado" && (
        <form className="border-borda-forte flex flex-wrap items-end gap-3 border-y py-4" action="/resumo">
          {typeof sp.mes === "string" && <input type="hidden" name="mes" value={sp.mes} />}
          <input type="hidden" name="periodo" value="personalizado" />
          {[...new URLSearchParams(paramsDoRecorte(recorte))].map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <label className="rotulo">
            De
            <input type="date" name="de" defaultValue={atual.inicio} className="campo mt-1 w-44" required />
          </label>
          <label className="rotulo">
            Até
            <input type="date" name="ate" defaultValue={atual.fim} className="campo mt-1 w-44" required />
          </label>
          <button className="btn btn-primario">Ver período</button>
        </form>
      )}

      {semNada && (
        <div className="solta vazio">
          <span className="vazio-icone">
            <BarChart3 className="size-5" aria-hidden />
          </span>
          <p className="font-medium">{filtrado ? "Nada com esse filtro no período" : "Nada lançado neste período"}</p>
          <p className="text-texto-2 max-w-xs text-[13px]">
            Com os primeiros lançamentos, aqui aparecem para onde foi o dinheiro e se você está gastando mais rápido.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <BotaoAdicionar rotulo="Adicionar lançamento" />
            {ultimoMes && (
              <Link href={`/resumo?mes=${ultimoMes}${paramsDoRecorte(recorte) && `&${paramsDoRecorte(recorte)}`}`} className="btn btn-secundario">
                Ver {rotuloMes(ultimoMes).toLowerCase()}
              </Link>
            )}
          </div>
        </div>
      )}

      {!semNada && (
        <>
          <section aria-label="Números do período" className="faixa grid grid-cols-2 lg:grid-cols-5">
            {(
              [
                ["Entradas", r.entradas, ra.entradas, true],
                ["Gastos", r.saidas, ra.saidas, false],
                ["Investido", r.investido, ra.investido, true],
                ["Saldo", r.saldo, ra.saldo, true],
              ] as const
            ).map(([rotulo, v, a, bom]) => (
              <div key={rotulo} className="painel min-w-0">
                <p className="text-texto-3 text-[12px]">{rotulo}</p>
                <p className="valor mt-1 text-[18px] font-medium md:text-[22px]">{formatarBRL(v)}</p>
                {temAnterior && <Variacao atual={v} anterior={a} bomSubir={bom} />}
              </div>
            ))}
            <div className="painel col-span-2 max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:justify-between max-lg:gap-x-3 lg:col-span-1">
              <p className="text-texto-3 text-[12px]">Taxa de economia</p>
              <p className="valor mt-1 text-[18px] font-medium md:text-[22px]">{taxa === null ? "—" : pct(taxa)}</p>
              <p className="text-texto-3 mt-1 text-[12px] max-lg:mt-0 max-lg:w-full">
                {taxa === null
                  ? "Sem entradas no período"
                  : taxaAnt !== null
                    ? `antes, ${pct(taxaAnt)}`
                    : taxa < 0
                      ? "você gastou mais do que entrou"
                      : "do que entrou não virou gasto"}
              </p>
            </div>
          </section>

          {insights.length > 0 && (
            <section aria-labelledby="titulo-insights" className="painel">
              <h2 id="titulo-insights" className="titulo-secao mb-3">
                O que chamou atenção
              </h2>
              <ul className="grid gap-x-8 gap-y-3 md:grid-cols-3">
                {insights.map((t) => (
                  <li key={t} className="text-[15px] leading-relaxed text-pretty">
                    {t}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {ritmo && ritmo.diaReferencia > 0 && (
            <section className="painel">
              <GraficoRitmo
                atual={ritmo.atual}
                media={ritmo.media}
                dias={diasNoMes(mes)}
                frase={fraseRitmo(ritmo)}
                rotuloMes={rotuloMes(mes)}
                mesesComparados={ritmo.mesesComparados}
              />
            </section>
          )}
        </>
      )}

      {mensal.filter((m) => m.entradas || m.saidas || m.investido).length > 1 && (
        <section className="painel">
          <GraficoMensal meses={mensal} />
        </section>
      )}

      {!semNada && (
        <>
          {/* Filtrado por um, o próprio quadro dele teria uma linha só: some. */}
          <div className="grid grid-cols-1 items-start gap-6 empty:hidden lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
            {!recorte.empreendimento && (
              <ResultadoPorGrupo por="empreendimento" movs={doAtual} modo={modo} link={(id) => link(periodo, { empreendimento: id })} />
            )}
            {!recorte.centro && <ResultadoPorGrupo por="centro" movs={doAtual} modo={modo} link={(id) => link(periodo, { centro: id })} />}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section aria-labelledby="titulo-cats" className="painel min-w-0 lg:col-span-7">
              <h2 id="titulo-cats" className="titulo-secao">
                Em que categorias gastei?
              </h2>
              <p className="text-texto-2 mt-0.5 mb-4 text-[13px]">{temAnterior ? "A parte de cada uma e quanto mudou." : "A parte de cada uma no total."}</p>
              {categorias.length === 0 ? (
                <p className="text-texto-2 text-[14px]">Nenhum gasto no período.</p>
              ) : (
                <>
                  <div className="mb-4">
                    <RoscaCategorias
                      itens={categorias.map((c) => ({ categoria: c.categoria, total: c.total, cor: cores.get(c.categoria) ?? "var(--texto-3)" }))}
                      total={categorias.reduce((s, c) => s + c.total, 0)}
                    />
                  </div>
                  <ul className="-mx-2">
                    {categorias.map((c) => {
                      const cor = cores.get(c.categoria) ?? "var(--texto-3)";
                      const v = c.variacao;
                      return (
                        <li key={c.categoria}>
                          <Link
                            href={`/transacoes?${paramMes}categoria=${encodeURIComponent(c.categoria)}`}
                            className="hover:bg-superficie-2 block rounded-lg px-2 py-2"
                          >
                            <div className="flex items-center gap-2 text-[14px]">
                              <span className="size-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
                              <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                              <span className="valor font-medium">{formatarBRL(c.total)}</span>
                              <span className="tabular text-texto-3 w-10 text-right text-[12px]">{pct(c.participacao)}</span>
                              {temAnterior && (
                                <span
                                  className={`tabular w-14 text-right text-[12px] ${v === null ? "text-texto-3" : "text-texto-2"}`}
                                  title={`Antes: ${formatarBRL(c.anterior)}`}
                                >
                                  {v === null ? "novo" : `${v > 0 ? "▲" : v < 0 ? "▼" : "="} ${Math.abs(Math.round(v * 100))}%`}
                                </span>
                              )}
                            </div>
                            <div className={`bg-superficie-2 mt-1.5 ml-4 h-1.5 rounded-full ${temAnterior ? "mr-28" : "mr-12"}`}>
                              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (c.total / maxCat) * 100)}%`, background: cor }} />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            <div className="min-w-0 space-y-6 lg:col-span-5">
              <section className="painel">
                <Calendario dias={dias} hoje={hoje} />
              </section>

              <section aria-labelledby="titulo-pessoas-r" className="painel">
                <h2 id="titulo-pessoas-r" className="titulo-secao mb-3">
                  Quanto foi para cada pessoa?
                </h2>
                {pessoas.length === 0 ? (
                  <p className="text-texto-2 text-[14px]">Nenhuma transação com pessoas no período.</p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead className="text-texto-3 text-left text-[12px]">
                      <tr>
                        <th className="pb-2 font-medium">Pessoa</th>
                        <th className="pb-2 text-right font-medium">Enviou</th>
                        <th className="pb-2 text-right font-medium">Recebeu</th>
                        <th className="pb-2 text-right font-medium">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pessoas.map((p) => (
                        <tr key={p.pessoa} className="border-borda border-t">
                          <td className="py-2 font-medium">{p.pessoa}</td>
                          <td className="valor py-2 text-right">{formatarBRL(p.enviado)}</td>
                          <td className="valor py-2 text-right">{formatarBRL(p.recebido)}</td>
                          <td className={`valor py-2 text-right ${p.saldo > 0 ? "text-entrada" : ""}`}>{formatarBRL(p.saldo, { sinal: true })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>
          </div>

          {r.faturasIgnoradas > 0 && (
            <p className="text-texto-3 text-[12px]">
              {formatarBRL(r.faturasIgnoradas)} em pagamento de fatura não entraram nos gastos: você acompanha o cartão por compra (
              <Link href="/ajustes#cartao" className="underline">
                mudar
              </Link>
              ).
            </p>
          )}
        </>
      )}

      {detetive && <CartaoAssinaturas d={detetive} />}
    </div>
  );
}

export default function Resumo({ searchParams }: PageProps<"/resumo">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
