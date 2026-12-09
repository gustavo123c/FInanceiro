import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { exigirUsuario, listarRecorrencias, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { calcularResumo, filtrarPeriodo, riscoCartaoEmDobro, totaisPorPessoa } from "@/lib/financas/calculos";
import { composicao, fraseComparacaoSaldo, fraseRitmo, ritmoDoMes } from "@/lib/financas/analise";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { deslocarMes, diasNoMes, limitesDoMes, mesSelecionado, nomeMes, rotuloDiaLongo, rotuloMes } from "@/lib/financas/periodo";
import type { TransacaoVista } from "@/lib/tipos-app";
import { ValorDestaque } from "@/components/ui/Valor";
import { GraficoRitmo } from "@/components/graficos/GraficoRitmo";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { AlertaSemData, BotaoAdicionar, EstadoVazio, ProximosPagamentos, type Pagamento } from "@/components/inicio/Interativos";

export const metadata: Metadata = { title: "Início" };

const pct = (f: number) => `${Math.round(f * 100)}%`;

async function Conteudo({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { supabase, perfil } = await exigirUsuario();
  const hoje = hojeISO();
  const mes = mesSelecionado((await searchParams).mes, hoje);
  const modo = perfil.modo_cartao;
  const { inicio, fim } = limitesDoMes(mes);
  const inicioHistorico = `${deslocarMes(mes, -3)}-01`;

  const [todas, semData, recorrencias, { count: totalGeral }] = await Promise.all([
    transacoesDoPeriodo(supabase, inicioHistorico, fim),
    transacoesSemData(supabase),
    listarRecorrencias(supabase),
    supabase.from("transacoes").select("id", { count: "exact", head: true }),
  ]);
  const doPeriodo = (i: string, f: string) => filtrarPeriodo(todas, i, f) as TransacaoVista[];

  const doMes = doPeriodo(inicio, fim);
  if (doMes.length === 0 && semData.length === 0) {
    return (
      <>
        <h1 className="sr-only">Início</h1>
        <EstadoVazio rotuloMes={rotuloMes(mes).toLowerCase()} temHistorico={(totalGeral ?? 0) > 0} />
      </>
    );
  }

  const r = calcularResumo(doMes, modo);
  const mesAnt = deslocarMes(mes, -1);
  const lAnt = limitesDoMes(mesAnt);
  const doAnterior = doPeriodo(lAnt.inicio, lAnt.fim);
  const rAnt = doAnterior.length ? calcularResumo(doAnterior, modo) : null;
  const comparacao = fraseComparacaoSaldo(r.saldo, rAnt?.saldo ?? null, mesAnt);
  const subiu = rAnt ? r.saldo >= rAnt.saldo : true;
  const comp = composicao(r);
  const anteriores = [1, 2, 3].map((n) => {
    const m = deslocarMes(mes, -n);
    const l = limitesDoMes(m);
    return { mes: m, movs: doPeriodo(l.inicio, l.fim) };
  });
  const ritmo = ritmoDoMes(doMes, mes, anteriores, hoje, modo);
  const top = r.porCategoria.slice(0, 5);
  const pessoas = totaisPorPessoa(doMes).slice(0, 5);
  const risco = riscoCartaoEmDobro(doMes, modo);
  const cores = new Map(doMes.filter((t) => t.categoria).map((t) => [t.categoria!, t.categoriaCor ?? "var(--texto-3)"]));
  const paramMes = mes === hoje.slice(0, 7) ? "" : `mes=${mes}`;
  const comMes = (href: string, extra?: string) => {
    const q = [paramMes, extra].filter(Boolean).join("&");
    return q ? `${href}?${q}` : href;
  };

  // Próximos 30 dias: recorrências ativas + vencimento do cartão
  const limite = somarDias(hoje, 30);
  const pagamentos: Pagamento[] = recorrencias
    .filter((x) => x.ativa && x.proximaData <= limite && x.tipo !== "entrada")
    .slice(0, 5)
    .map((x) => ({
      id: x.id,
      descricao: x.descricao,
      data: x.proximaData,
      rotuloData: x.proximaData < hoje ? `Atrasado · ${rotuloDiaLongo(x.proximaData, hoje)}` : rotuloDiaLongo(x.proximaData, hoje),
      valorCentavos: x.valorCentavos,
      tipo: "recorrencia",
    }));
  if (perfil.cartao_dia_vencimento) {
    const d = perfil.cartao_dia_vencimento;
    const noMes = (m: string) => `${m}-${String(Math.min(d, diasNoMes(m))).padStart(2, "0")}`;
    let alvo = noMes(hoje.slice(0, 7));
    if (alvo < hoje) alvo = noMes(deslocarMes(hoje.slice(0, 7), 1));
    pagamentos.push({
      id: null,
      descricao: "Fatura do cartão",
      data: alvo,
      rotuloData: `Vence ${rotuloDiaLongo(alvo, hoje).toLowerCase()}`,
      valorCentavos: null,
      tipo: "fatura",
    });
    pagamentos.sort((a, b) => a.data.localeCompare(b.data));
  }

  const segmentos = [
    { rotulo: "Gastos", fracao: comp.gasto, cor: "var(--serie-gasto)" },
    { rotulo: "Investido", fracao: comp.investido, cor: "var(--invest)" },
    { rotulo: "Sobrou", fracao: comp.sobra, cor: "var(--entrada)" },
  ].filter((s) => s.fracao > 0);

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <h1 className="sr-only">Início · {rotuloMes(mes)}</h1>

      <div className="min-w-0 space-y-4 lg:col-span-5">
        {/* Saldo */}
        <section className="card p-5 md:p-6" aria-labelledby="titulo-saldo">
          <h2 id="titulo-saldo" className="text-texto-2 text-[13px] font-medium">
            Saldo de {nomeMes(mes)}
          </h2>
          <p className="mt-1 text-[44px] leading-[1.1] font-semibold tracking-tight">
            <ValorDestaque centavos={r.saldo} />
          </p>
          {comparacao && (
            <p className={`mt-1 flex items-center gap-1 text-[13px] ${subiu ? "text-entrada" : "text-texto-2"}`}>
              {subiu ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />}
              <span className="valor">{comparacao}</span>
            </p>
          )}

          <dl className="border-borda mt-5 grid grid-cols-3 gap-3 border-t pt-4">
            {(
              [
                ["Entradas", r.entradas],
                ["Gastos", r.saidas],
                ["Investido", r.investido],
              ] as const
            ).map(([rotulo, v]) => (
              <div key={rotulo} className="min-w-0">
                <dt className="text-texto-3 text-[12px]">{rotulo}</dt>
                <dd className="valor mt-0.5 text-[15px] font-semibold sm:text-[16px]">{formatarBRL(v)}</dd>
              </div>
            ))}
          </dl>

          {segmentos.length > 0 && (
            <div className="mt-5">
              <p className="text-texto-3 mb-2 text-[12px]">
                {r.entradas > 0 ? "Para onde foi o que entrou" : "Sem entradas neste mês"}
                {comp.excedente > 0 && (
                  <>
                    {" · "}
                    <span className="text-alerta">gastou {formatarBRL(comp.excedente)} além do que entrou</span>
                  </>
                )}
              </p>
              <div
                className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
                role="img"
                aria-label={segmentos.map((s) => `${s.rotulo} ${pct(s.fracao)}`).join(", ")}
              >
                {segmentos.map((s) => (
                  <span key={s.rotulo} className="h-full" style={{ width: `${s.fracao * 100}%`, background: s.cor }} />
                ))}
              </div>
              <ul className="text-texto-2 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
                {segmentos.map((s) => (
                  <li key={s.rotulo} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: s.cor }} aria-hidden />
                    {s.rotulo} <span className="tabular text-texto">{pct(s.fracao)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {risco && (
          <div role="alert" className="card flex gap-3 p-4 text-[13px]">
            <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
            <p>
              Você lançou compras no crédito <b>e</b> o pagamento da fatura. No modo “só pela fatura”, o gasto pode estar contado duas vezes.{" "}
              <Link href="/ajustes#cartao" className="font-medium underline">
                Revisar
              </Link>
            </p>
          </div>
        )}

        <AlertaSemData itens={semData} />

        {/* Ritmo */}
        {ritmo.diaReferencia > 0 && (
          <section className="card p-5">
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

        {/* Categorias */}
        {top.length > 0 && (
          <section className="card p-5" aria-labelledby="titulo-cat">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="titulo-cat" className="titulo-secao">
                Onde mais gastei?
              </h2>
              <Link href={comMes("/resumo")} className="text-texto-2 hover:text-texto text-[13px]">
                Ver resumo
              </Link>
            </div>
            <ul className="-mx-2">
              {top.map((c) => {
                const f = r.saidas > 0 ? c.total / r.saidas : 0;
                const cor = cores.get(c.categoria) ?? "var(--texto-3)";
                return (
                  <li key={c.categoria}>
                    <Link
                      href={comMes("/transacoes", `categoria=${encodeURIComponent(c.categoria)}`)}
                      className="group hover:bg-superficie-2 block rounded-lg px-2 py-2"
                    >
                      <div className="flex items-center gap-2 text-[14px]">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                        <span className="valor font-medium">{formatarBRL(c.total)}</span>
                        <span className="tabular text-texto-3 w-10 text-right text-[12px]">{pct(f)}</span>
                        <ChevronRight className="text-texto-3 size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </div>
                      <div className="bg-superficie-2 mt-1.5 mr-14 ml-4 h-1.5 rounded-full">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(2, f * 100)}%`, background: cor }} />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Pessoas */}
        {pessoas.length > 0 && (
          <section className="card p-5" aria-labelledby="titulo-pessoas">
            <h2 id="titulo-pessoas" className="titulo-secao mb-3">
              Com quem troquei dinheiro?
            </h2>
            <ul className="-mx-2">
              {pessoas.map((p) => (
                <li key={p.pessoa}>
                  <Link
                    href={comMes("/transacoes", `pessoa=${encodeURIComponent(p.pessoa)}`)}
                    className="hover:bg-superficie-2 flex items-center gap-3 rounded-lg px-2 py-2"
                  >
                    <span className="bg-superficie-3 grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold">{p.pessoa.charAt(0)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{p.pessoa}</span>
                      <span className="valor text-texto-3 block text-[12px]">
                        {[p.enviado ? `enviou ${formatarBRL(p.enviado)}` : null, p.recebido ? `recebeu ${formatarBRL(p.recebido)}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className={`valor text-[14px] font-medium ${p.saldo > 0 ? "text-entrada" : ""}`}>{formatarBRL(p.saldo, { sinal: true })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ProximosPagamentos itens={pagamentos} />
      </div>

      {/* Últimos lançamentos */}
      <section className="min-w-0 lg:col-span-7" aria-labelledby="titulo-ultimos">
        <div className="mb-3 flex items-center justify-between gap-3 px-2 md:px-3">
          <h2 id="titulo-ultimos" className="titulo-secao">
            Últimos lançamentos
          </h2>
          <BotaoAdicionar className="btn btn-secundario btn-sm md:hidden" />
        </div>
        {doMes.length ? (
          <ListaTransacoes transacoes={doMes.slice(0, 10)} hoje={hoje} modo={modo} />
        ) : (
          <p className="text-texto-2 px-3 text-[14px]">Nenhum lançamento com data em {nomeMes(mes)}.</p>
        )}
        {doMes.length > 0 && (
          <Link href={comMes("/transacoes")} className="btn btn-fantasma mt-3 w-full">
            Ver todas as transações ({doMes.length}) <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </section>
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
