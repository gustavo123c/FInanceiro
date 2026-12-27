import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { paramsDoRecorte } from "@/lib/financas/recorte";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { ResultadoPorGrupo } from "@/components/ResultadoPorGrupo";
import { CartaoAssinaturas } from "@/components/inicio/Detetive";
import { BotaoAdicionar } from "@/components/inicio/Interativos";
import { fraseRitmo } from "@/lib/financas/analise";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { PERIODOS, diasNoMes, rotuloMes, type Periodo } from "@/lib/financas/periodo";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { GraficoMensal } from "@/components/graficos/GraficoMensal";
import { GraficoRitmo } from "@/components/graficos/GraficoRitmo";
import { Calendario } from "@/components/graficos/Calendario";
import { carregarResumo } from "@/lib/resumo-dados";
import { Categorias } from "@/components/resumo/Categorias";
import { Numeros } from "@/components/resumo/Numeros";
import { Pessoas } from "@/components/resumo/Pessoas";

export const metadata: Metadata = { title: "Resumo do mês" };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/resumo">["searchParams"] }) {
  const sp = await searchParams;
  const {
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
  } = await carregarResumo(sp);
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
      <div className="flex items-center justify-between gap-4 md:items-end">
        <div className="min-w-0">
          <h1 className="titulo-pagina">Resumo do mês</h1>
          <p className="text-texto-2 text-[13px]">
            {empresa.nome} · {tituloPeriodo}
            {rotuloFiltro && <b className="text-texto font-medium"> · {rotuloFiltro}</b>}
          </p>
          {!semNada && (
            <p className="text-texto-3 text-[13px]">
              {temAnterior ? `Comparado com ${rotuloAnt}` : `Nada lançado em ${periodo === "mes" ? rotuloAnt : "um período anterior"} para comparar`}
            </p>
          )}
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
          <Numeros atual={r} anterior={temAnterior ? ra : null} />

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
            <Categorias categorias={categorias} cores={cores} temAnterior={temAnterior} paramMes={paramMes} />

            <div className="min-w-0 space-y-6 lg:col-span-5">
              <section className="painel">
                <Calendario dias={dias} hoje={hoje} />
              </section>

              <Pessoas pessoas={pessoas} />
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
