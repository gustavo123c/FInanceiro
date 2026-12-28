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
import { Destaque } from "@/components/ui/Destaque";
import { Dobra } from "@/components/ui/Dobra";
import { Recolher } from "@/components/ui/Recolher";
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

  const meses = mensal.filter((m) => m.entradas || m.saidas || m.investido).length;
  return (
    <div className="mx-auto max-w-[900px] space-y-12">
      <header>
        <div className="flex items-center justify-between gap-4">
          <h1 className="titulo-pagina">Resumo do mês</h1>
          <BotaoImprimir />
        </div>
        <p className="somente-impressao">
          {empresa.nome} · {tituloPeriodo}
          {rotuloFiltro && ` · ${rotuloFiltro}`}
        </p>
        <Recolher resumo={[tituloPeriodo, rotuloFiltro].filter(Boolean).join(" · ")} aberto={periodo === "personalizado"}>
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
          {periodo === "personalizado" && (
            <form className="flex flex-wrap items-end gap-3 py-2" action="/resumo">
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

          <FiltroRecorte className="-mx-4 px-4 md:mx-0 md:px-0" />
        </Recolher>
      </header>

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
          <Destaque rotulo={r.saldo < 0 ? "Faltou" : "Sobrou"} centavos={Math.abs(r.saldo)}>
            <p>
              Entraram <span className="valor text-texto">{formatarBRL(r.entradas)}</span> e saíram{" "}
              <span className="valor text-texto">{formatarBRL(r.saidas)}</span>
              {r.investido > 0 && (
                <>
                  , com <span className="valor text-texto">{formatarBRL(r.investido)}</span> investidos
                </>
              )}
              .
            </p>
            {insights.length > 0 && <p className="mt-1">{insights[0]}</p>}
          </Destaque>

          <Categorias categorias={categorias} temAnterior={temAnterior} paramMes={paramMes} />
        </>
      )}

      <div>
        {!semNada && (
          <Dobra titulo="Entradas, gastos e saldo" valor={temAnterior ? `Comparado com ${rotuloAnt}` : undefined}>
            <Numeros atual={r} anterior={temAnterior ? ra : null} />
            {r.faturasIgnoradas > 0 && (
              <p className="text-texto-2 mt-2 text-[14px]">
                {formatarBRL(r.faturasIgnoradas)} em pagamento de fatura não entraram nos gastos: você acompanha o cartão por compra (
                <Link href="/ajustes#cartao" className="underline">
                  mudar
                </Link>
                ).
              </p>
            )}
          </Dobra>
        )}
        {insights.length > 1 && !semNada && (
          <Dobra titulo="O que mais chamou atenção" valor={insights.length - 1}>
            <ul className="space-y-3">
              {insights.slice(1).map((t) => (
                <li key={t} className="text-[15px] text-pretty">
                  {t}
                </li>
              ))}
            </ul>
          </Dobra>
        )}
        {!semNada && ritmo && ritmo.diaReferencia > 0 && (
          <Dobra titulo={ritmo.media ? "Estou gastando mais rápido?" : "Como o gasto cresceu no mês"}>
            <GraficoRitmo
              atual={ritmo.atual}
              media={ritmo.media}
              dias={diasNoMes(mes)}
              frase={fraseRitmo(ritmo)}
              rotuloMes={rotuloMes(mes)}
              mesesComparados={ritmo.mesesComparados}
            />
          </Dobra>
        )}
        {meses > 1 && (
          <Dobra titulo="Mês a mês" valor={`${meses} meses`} aberta={semNada}>
            <GraficoMensal meses={mensal} />
          </Dobra>
        )}
        {!semNada && (
          <>
            <Dobra titulo="Em que dias eu gasto">
              <Calendario dias={dias} hoje={hoje} />
            </Dobra>
            {/* Filtrado por um, o próprio quadro dele teria uma linha só: some. */}
            {!recorte.empreendimento && (
              <ResultadoPorGrupo por="empreendimento" movs={doAtual} modo={modo} link={(id) => link(periodo, { empreendimento: id })} />
            )}
            {!recorte.centro && <ResultadoPorGrupo por="centro" movs={doAtual} modo={modo} link={(id) => link(periodo, { centro: id })} />}
            {pessoas.length > 0 && (
              <Dobra titulo="Quanto foi para cada pessoa" valor={pessoas.length}>
                <Pessoas pessoas={pessoas} />
              </Dobra>
            )}
          </>
        )}
        {detetive && <CartaoAssinaturas d={detetive} />}
      </div>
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
