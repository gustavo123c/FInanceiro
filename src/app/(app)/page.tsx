import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { carregarInicio } from "@/lib/inicio-dados";
import { rotuloComparacao } from "@/lib/financas/comparativo";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { nomeMes, rotuloMes } from "@/lib/financas/periodo";
import type { Projecao } from "@/lib/financas/projecao";
import { paramsDoRecorte } from "@/lib/financas/recorte";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { ListaTransacoes } from "@/components/transacoes/ListaTransacoes";
import { RioDoMes } from "@/components/inicio/RioDoMes";
import "@/components/inicio/rio.css";
import { FazerAgora } from "@/components/inicio/FazerAgora";
import { Horizonte } from "@/components/inicio/Horizonte";
import { EstadoVazio, MesAnterior } from "@/components/inicio/Interativos";
import { CofrinhosDoInicio } from "@/components/inicio/CofrinhosDoInicio";
import { MetasDoMes } from "@/components/inicio/MetasDoMes";
import { SEM_CATEGORIA } from "@/lib/financas/lista";

export const metadata: Metadata = { title: "Visão geral" };

/** Uma linha do resumo: o que é, o detalhe embaixo e o valor à direita. */
function LinhaResumo({
  rotulo,
  valor,
  contexto,
  href,
  tom = "",
  metade,
}: {
  rotulo: string;
  valor: string;
  contexto: string;
  href?: string;
  tom?: string;
  /** No celular, divide a linha com a vizinha: o valor desce para baixo do nome. */
  metade?: boolean;
}) {
  const conteudo = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{rotulo}</span>
        <span className={`text-texto-3 block text-[13px] ${metade ? "max-lg:hidden" : ""}`}>{contexto}</span>
      </span>
      <span className={`valor text-[20px] font-medium ${tom}`}>{valor}</span>
      {href && <ChevronRight className={`text-texto-3 -mr-1 size-4 shrink-0 ${metade ? "max-lg:hidden" : ""}`} aria-hidden />}
    </>
  );
  return (
    <li className={metade ? "metade" : ""}>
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

/** Quanto dá para gastar por dia. Tocar abre a conta inteira: o número só vale se der para conferir. */
function PodeGastar({ p, entrou }: { p: Projecao; entrou: boolean }) {
  const linhas: [string, string][] = [
    ["Sobrou no mês até hoje", formatarBRL(p.saldoHoje)],
    ...(p.aReceber ? ([["A receber até o fim do mês", formatarBRL(p.aReceber, { sinal: true })]] as [string, string][]) : []),
    ...(p.aPagar ? ([["Contas que faltam pagar", formatarBRL(-p.aPagar)]] as [string, string][]) : []),
    ["Livre para gastar", formatarBRL(p.livre)],
    ["Dias que faltam, contando hoje", String(p.diasRestantes)],
  ];
  return (
    <li>
      <details className="group">
        <summary className="linha-resumo toque cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">Pode gastar por dia</span>
            <span className="text-texto-3 block text-[13px]">
              {p.porDia === 0
                ? p.aPagar > 0
                  ? "As contas já passam do que sobrou"
                  : entrou
                    ? "O que entrou no mês já foi usado"
                    : "Ainda não entrou dinheiro neste mês"
                : p.diasRestantes === 1
                  ? "Hoje é o último dia do mês"
                  : `Nos ${p.diasRestantes} dias que faltam no mês`}
            </span>
          </span>
          <span className={`valor text-[20px] font-medium ${p.porDia === 0 ? "text-alerta" : "text-entrada"}`}>{formatarBRL(p.porDia)}</span>
          <ChevronRight className="text-texto-3 -mr-1 size-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden />
        </summary>
        <dl className="pb-4 text-[14px]">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-4 py-1">
              <dt className="text-texto-2">{rotulo}</dt>
              <dd className="valor">{valor}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const d = await carregarInicio(await searchParams);
  if (d.vazio) {
    return (
      <>
        <h1 className="sr-only">Início</h1>
        <EstadoVazio rotuloMes={rotuloMes(d.mes).toLowerCase()} temHistorico={!d.nuncaLancou} ultimo={d.ultimoMes} />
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
      <div className="min-w-0 max-lg:contents lg:col-span-5 lg:space-y-10">
        <header className="max-lg:order-1">
          <h1 className="titulo-pagina">Visão geral</h1>
          <p className="text-texto-2 mt-1 text-[14px]">
            {d.empresa.nome} · {rotuloMes(d.mes)}
            {d.rotuloFiltro && <b className="text-texto font-medium"> · {d.rotuloFiltro}</b>}
          </p>
          {d.ultimoMes && <MesAnterior {...d.ultimoMes} className="mt-1 text-[14px]" />}
          <FiltroRecorte className="-mx-4 mt-3 w-[calc(100%+2rem)] px-4 lg:mx-0 lg:w-full lg:px-0" />
        </header>

        <section aria-label="Números que importam hoje" className="max-lg:order-3 lg:mt-7">
          <ul className="resumo-linhas">
            {projecao && (
              <>
                <PodeGastar p={projecao} entrou={r.entradas > 0} />
                <LinhaResumo
                  rotulo={`${mes[0].toUpperCase()}${mes.slice(1)} deve fechar com`}
                  valor={formatarBRL(projecao.saldoFinal)}
                  tom={projecao.saldoFinal < 0 ? "text-perigo" : ""}
                  contexto={
                    Number(d.hoje.slice(8)) < 7
                      ? `No gasto de costume${projecao.aReceber > 0 ? "" : ", sem novas entradas"}`
                      : projecao.aReceber > 0
                        ? "Se você seguir no ritmo de agora"
                        : "Neste ritmo, se não entrar mais nada"
                  }
                />
              </>
            )}
            {d.saldoContas !== null && (
              <LinhaResumo rotulo="Nas contas" valor={formatarBRL(d.saldoContas)} contexto={d.nomesContas.slice(0, 3).join(", ")} href="/contas" />
            )}
            <LinhaResumo rotulo="A pagar" valor={formatarBRL(d.aPagar)} contexto="Tudo o que está em aberto" href="/vencimentos" metade />
            <LinhaResumo rotulo="A receber" valor={formatarBRL(d.aReceber)} contexto="Tudo o que está em aberto" href="/vencimentos?tipo=receber" metade />
          </ul>
        </section>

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
            semCategoria={d.semCategoria}
            conferirBanco={d.conferirBanco}
            links={{
              abertos: fila("abertos"),
              revisao: fila("revisao"),
              espera: fila("espera"),
              semCategoria: comMes("/transacoes", `categoria=${encodeURIComponent(SEM_CATEGORIA)}`),
            }}
          />
          {d.metas.length > 0 && <MetasDoMes metas={d.metas} mes={d.mes} />}
          {d.ehMesAtual && d.cofrinhos.length > 0 && <CofrinhosDoInicio cofrinhos={d.cofrinhos} hoje={d.hoje} />}
        </div>
      </div>

      <div className="min-w-0 max-lg:contents lg:col-span-7 lg:space-y-10">
        <div className="min-w-0 max-lg:order-2">
          <RioDoMes nomeMes={mes} totais={r} maiores={d.top}>
            {d.comparacao && (
              <span className="tabular inline-flex items-start gap-1.5">
                {d.subiu ? (
                  <ArrowUp className="mt-[0.32em] size-3.5 shrink-0" aria-hidden />
                ) : (
                  <ArrowDown className="mt-[0.32em] size-3.5 shrink-0" aria-hidden />
                )}
                {d.comparacao}
              </span>
            )}
          </RioDoMes>
        </div>

        {d.horizonte && (
          <div className="min-w-0 max-lg:order-5">
            <Horizonte {...d.horizonte} />
          </div>
        )}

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
