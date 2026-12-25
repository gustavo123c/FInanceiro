import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { carregarInicio } from "@/lib/inicio-dados";
import { rotuloComparacao } from "@/lib/financas/comparativo";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { nomeMes, rotuloMes } from "@/lib/financas/periodo";
import { paramsDoRecorte } from "@/lib/financas/recorte";
import { BotaoPerguntar } from "@/components/app/BotaoPerguntar";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { AnelDoMes } from "@/components/inicio/AnelDoMes";
import "@/components/inicio/anel.css";
import { FazerAgora } from "@/components/inicio/FazerAgora";
import { Horizonte } from "@/components/inicio/Horizonte";
import { EstadoVazio } from "@/components/inicio/Interativos";
import { MetasDoMes } from "@/components/inicio/MetasDoMes";

export const metadata: Metadata = { title: "Visão geral" };

/** Uma linha do resumo: o que é, o detalhe embaixo e o valor à direita. */
function LinhaResumo({ rotulo, valor, contexto, href, tom = "" }: { rotulo: string; valor: string; contexto: string; href?: string; tom?: string }) {
  const conteudo = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{rotulo}</span>
        <span className="text-texto-3 block text-[13px]">{contexto}</span>
      </span>
      <span className={`valor text-[20px] font-medium ${tom}`}>{valor}</span>
      {href && <ChevronRight className="text-texto-3 -mr-1 size-4 shrink-0" aria-hidden />}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="linha-resumo toque">
          {conteudo}
        </Link>
      ) : (
        <div className="linha-resumo">{conteudo}</div>
      )}
    </li>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const d = await carregarInicio(await searchParams);
  if (d.vazio) {
    return (
      <>
        <h1 className="sr-only">Início</h1>
        <EstadoVazio rotuloMes={rotuloMes(d.mes).toLowerCase()} temHistorico={!d.nuncaLancou} />
      </>
    );
  }
  const { resumo: r, projecao } = d;
  const mes = nomeMes(d.mes).toLowerCase();
  const paramRecorte = paramsDoRecorte(d.recorte);
  const comMes = (href: string, extra?: string) => {
    const q = [d.ehMesAtual ? "" : `mes=${d.mes}`, paramRecorte, extra].filter(Boolean).join("&");
    return q ? `${href}?${q}` : href;
  };
  const fila = (f: string) => `/transacoes?fila=${f}${paramRecorte && `&${paramRecorte}`}`;

  return (
    <div className="grid grid-cols-1 items-start gap-x-14 gap-y-10 lg:grid-cols-12">
      <div className="min-w-0 max-lg:contents lg:col-span-5">
        <header className="max-lg:order-1">
          <h1 className="titulo-pagina">Visão geral</h1>
          <p className="text-texto-2 mt-1 text-[14px]">
            {d.empresa.nome} · {rotuloMes(d.mes)}
            {d.rotuloFiltro && <b className="text-texto font-medium"> · {d.rotuloFiltro}</b>}
          </p>
          <BotaoPerguntar className="btn btn-secundario btn-sm mt-4 max-lg:hidden" />
          <FiltroRecorte className="-mx-4 mt-3 w-[calc(100%+2rem)] px-4 lg:mx-0 lg:w-full lg:px-0" />
        </header>

        <section aria-label="Números que importam hoje" className="max-lg:order-3 lg:mt-7">
          <ul className="resumo-linhas">
            {projecao && (
              <>
                <LinhaResumo
                  rotulo="Pode gastar por dia"
                  valor={formatarBRL(projecao.porDia)}
                  tom={projecao.porDia === 0 ? "text-alerta" : "text-entrada"}
                  contexto={
                    projecao.porDia === 0
                      ? "As contas fixas já passam do que sobrou"
                      : projecao.diasRestantes === 1
                        ? "Hoje é o último dia do mês"
                        : `Nos ${projecao.diasRestantes} dias que faltam no mês`
                  }
                />
                <LinhaResumo
                  rotulo={`${mes[0].toUpperCase()}${mes.slice(1)} deve fechar com`}
                  valor={formatarBRL(projecao.saldoFinal)}
                  tom={projecao.saldoFinal < 0 ? "text-perigo" : ""}
                  contexto="Se você seguir no ritmo de agora"
                />
              </>
            )}
            {d.saldoContas !== null && (
              <LinhaResumo rotulo="Nas contas" valor={formatarBRL(d.saldoContas)} contexto={d.nomesContas.slice(0, 3).join(", ")} href="/contas" />
            )}
            <LinhaResumo rotulo="A pagar" valor={formatarBRL(d.aPagar)} contexto="Tudo o que está em aberto" href="/vencimentos" />
            <LinhaResumo rotulo="A receber" valor={formatarBRL(d.aReceber)} contexto="Tudo o que está em aberto" href="/vencimentos?tipo=receber" />
          </ul>
        </section>
      </div>

      <div className="min-w-0 max-lg:order-2 lg:col-span-7">
        <AnelDoMes nomeMes={mes} totais={r}>
          {d.comparacao && (
            <span className="valor inline-flex items-center gap-1.5">
              {d.subiu ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />}
              {d.comparacao}
            </span>
          )}
        </AnelDoMes>
      </div>

      <div className="min-w-0 max-lg:contents lg:col-span-5 lg:space-y-10">
        <div className="space-y-10 max-lg:order-4">
          {d.risco && (
            <p role="alert" className="flex gap-3 text-[14px]">
              <AlertTriangle className="text-alerta mt-0.5 size-5 shrink-0" aria-hidden />
              <span>
                Você lançou compras no crédito <b>e</b> o pagamento da fatura: o gasto pode estar contado duas vezes.{" "}
                <Link href="/ajustes#cartao" className="font-medium underline">
                  Revisar
                </Link>
              </span>
            </p>
          )}
          <FazerAgora
            tarefas={d.tarefas}
            hoje={d.hoje}
            aprovar={d.aprovar}
            links={{ abertos: fila("abertos"), revisao: fila("revisao"), espera: fila("espera") }}
          />
          {d.metas.length > 0 && <MetasDoMes metas={d.metas} mes={d.mes} />}
        </div>
        {d.top.length > 0 && (
          <section className="painel max-lg:order-6" aria-labelledby="titulo-cat">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 id="titulo-cat" className="titulo-secao">
                Para onde foi
              </h2>
              <Link href={comMes("/resumo")} className="text-marca -my-3 flex min-h-11 items-center text-[14px] font-medium hover:underline">
                Ver resumo
              </Link>
            </div>
            <ul>
              {d.top.map((c) => {
                const rotulo = c.comparacao ? rotuloComparacao(c.comparacao) : null;
                const parte = r.saidas > 0 ? c.total / r.saidas : 0;
                return (
                  <li key={c.categoria}>
                    <Link href={comMes("/transacoes", `categoria=${encodeURIComponent(c.categoria)}`)} className="toque block py-2.5">
                      <span className="flex items-baseline gap-3 text-[15px]">
                        <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                        {rotulo && <span className={`text-[13px] ${rotulo.tom === "acima" ? "text-alerta" : "text-texto-3"}`}>{rotulo.texto}</span>}
                        <span className="valor font-medium">{formatarBRL(c.total)}</span>
                      </span>
                      <span className="bg-superficie-2 mt-2 block h-1.5 rounded-full" aria-hidden>
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, parte * 100)}%`, background: c.cor }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <div className="min-w-0 max-lg:contents lg:col-span-7 lg:space-y-10">
        {d.horizonte && (
          <div className="min-w-0 max-lg:order-5">
            <Horizonte {...d.horizonte} />
          </div>
        )}

        <section className="min-w-0 max-lg:order-7" aria-labelledby="titulo-ultimos">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="titulo-ultimos" className="titulo-secao">
              Últimos lançamentos
            </h2>
            <Link href={comMes("/transacoes")} className="text-marca -my-3 flex min-h-11 items-center text-[14px] font-medium hover:underline">
              Ver todos ({d.doMes.length})
            </Link>
          </div>
          {d.doMes.length ? (
            <ListaTransacoes transacoes={d.doMes.slice(0, 5)} hoje={d.hoje} modo={d.modo} />
          ) : (
            <p className="text-texto-2 text-[14px]">
              Nenhum lançamento com data em {mes}
              {d.filtrado ? " com esse filtro" : ""}.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export default function Inicio({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
