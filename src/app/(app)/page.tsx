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
import { Dobra } from "@/components/ui/Dobra";
import { SEM_CATEGORIA } from "@/lib/financas/lista";

export const metadata: Metadata = { title: "Visão geral" };

/** Uma linha de número: o que é e o valor à direita. */
function LinhaResumo({ rotulo, valor, href, tom = "" }: { rotulo: string; valor: string; href?: string; tom?: string }) {
  const conteudo = (
    <>
      <span className="min-w-0 flex-1 text-[15px]">{rotulo}</span>
      <span className={`valor text-[17px] font-medium ${tom}`}>{valor}</span>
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

/** Quanto dá para gastar por dia. Tocar abre a conta inteira: o número só vale se der para conferir. */
function PodeGastar({ p, entrou }: { p: Projecao; entrou: boolean }) {
  const linhas: [string, string][] = [
    ["Sobrou no mês até hoje", formatarBRL(p.saldoHoje)],
    ...(p.aReceber ? ([["A receber até o fim do mês", formatarBRL(p.aReceber, { sinal: true })]] as [string, string][]) : []),
    ...(p.aPagar ? ([["Contas que faltam pagar", formatarBRL(-p.aPagar)]] as [string, string][]) : []),
    ["Livre para gastar", formatarBRL(p.livre)],
    ["Dias que faltam, contando hoje", String(p.diasRestantes)],
  ];
  const porque =
    p.porDia > 0
      ? p.diasRestantes === 1
        ? "Hoje é o último dia do mês."
        : `Nos ${p.diasRestantes} dias que faltam no mês.`
      : p.aPagar > 0
        ? "As contas já passam do que sobrou."
        : entrou
          ? "O que entrou no mês já foi usado."
          : "Ainda não entrou dinheiro neste mês.";
  return (
    <Dobra titulo="Pode gastar por dia" valor={formatarBRL(p.porDia)} tom={p.porDia === 0 ? "text-alerta" : "text-entrada"}>
      <p className="text-texto-2 mb-2 text-[15px]">{porque}</p>
      <dl className="text-[15px]">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex justify-between gap-4 py-1.5">
            <dt className="text-texto-2">{rotulo}</dt>
            <dd className="valor">{valor}</dd>
          </div>
        ))}
      </dl>
    </Dobra>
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

  const emAberto = (
    <ul>
      {d.saldoContas !== null && <LinhaResumo rotulo="Nas contas hoje" valor={formatarBRL(d.saldoContas)} href="/contas" />}
      <LinhaResumo rotulo="A pagar" valor={formatarBRL(d.aPagar)} href="/vencimentos" />
      <LinhaResumo rotulo="A receber" valor={formatarBRL(d.aReceber)} href="/vencimentos?tipo=receber" />
    </ul>
  );

  // Um número só (o Rio) e o que pede ação. O resto fica numa linha com a resposta curta, e abre ao tocar.
  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 lg:mb-10">
        <h1 className="titulo-pagina">Visão geral</h1>
        <FiltroRecorte recolhido />
        {d.ultimoMes && <MesAnterior {...d.ultimoMes} className="w-full text-[15px]" />}
      </header>

      <div data-chegar className="grid grid-cols-1 items-start gap-x-20 gap-y-12 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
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

        <div className="min-w-0 space-y-10 lg:col-span-5">
          {d.risco && (
            <p role="alert" className="flex gap-3 text-[15px]">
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

          <div>
            {projecao && <PodeGastar p={projecao} entrou={r.entradas > 0} />}
            {projecao ? (
              <Dobra titulo="Como o mês deve fechar" valor={formatarBRL(projecao.saldoFinal)} tom={projecao.saldoFinal < 0 ? "text-perigo" : ""}>
                <p className="text-texto-2 mb-1 text-[15px]">
                  {Number(d.hoje.slice(8)) < 7
                    ? `No gasto de costume${projecao.aReceber > 0 ? "" : ", sem novas entradas"}.`
                    : projecao.aReceber > 0
                      ? "Se você seguir no ritmo de agora."
                      : "Neste ritmo, se não entrar mais nada."}
                </p>
                {emAberto}
              </Dobra>
            ) : (
              <Dobra titulo="Contas e saldos" valor={d.saldoContas !== null ? formatarBRL(d.saldoContas) : undefined}>
                {emAberto}
              </Dobra>
            )}
            {d.horizonte && <Horizonte {...d.horizonte} />}
            {d.metas.length > 0 && <MetasDoMes metas={d.metas} mes={d.mes} />}
            {d.ehMesAtual && d.cofrinhos.length > 0 && <CofrinhosDoInicio cofrinhos={d.cofrinhos} hoje={d.hoje} />}
            {d.top.length > 0 && (
              <Dobra titulo="Para onde foi" valor={d.top[0].categoria}>
                <ul>
                  {d.top.map((c) => {
                    const rotulo = c.comparacao ? rotuloComparacao(c.comparacao) : null;
                    return (
                      <li key={c.categoria}>
                        <Link
                          href={comMes("/transacoes", `categoria=${encodeURIComponent(c.categoria)}`)}
                          className="toque flex min-h-12 items-baseline gap-3 py-3 text-[15px]"
                        >
                          <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                          {rotulo && <span className={`text-[13px] ${rotulo.tom === "acima" ? "text-alerta" : "text-texto-3"}`}>{rotulo.texto}</span>}
                          <span className="valor font-medium">{formatarBRL(c.total)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <Link href={comMes("/resumo")} className="text-marca inline-flex min-h-11 items-center text-[15px] font-medium hover:underline">
                  Ver o resumo do mês
                </Link>
              </Dobra>
            )}
            <Dobra titulo="Últimos lançamentos" valor={`${d.doMes.length} no mês`}>
              {d.doMes.length ? (
                <ListaTransacoes transacoes={d.doMes.slice(0, 5)} hoje={d.hoje} modo={d.modo} />
              ) : (
                <p className="text-texto-2 text-[15px]">
                  Nenhum lançamento com data em {mes}
                  {d.filtrado ? " com esse filtro" : ""}.
                </p>
              )}
              <Link href={comMes("/transacoes")} className="text-marca inline-flex min-h-11 items-center text-[15px] font-medium hover:underline">
                Ver todos
              </Link>
            </Dobra>
          </div>
        </div>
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
