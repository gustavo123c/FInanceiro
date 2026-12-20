import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight, ChevronRight, Inbox, Landmark, Wallet, type LucideIcon } from "lucide-react";
import { exigirUsuario, listarRecorrencias, rotuloDoRecorte, saldosDasContas, transacoesDaFila, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { calcularResumo, filtrarPeriodo, riscoCartaoEmDobro, totaisPorPessoa } from "@/lib/financas/calculos";
import { composicao, fraseComparacaoSaldo, fraseRitmo, previsaoDoMes, ritmoDoMes } from "@/lib/financas/analise";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { deslocarMes, diasNoMes, limitesDoMes, mesSelecionado, nomeMes, rotuloDiaLongo, rotuloMes } from "@/lib/financas/periodo";
import type { TransacaoVista } from "@/lib/tipos-app";
import { SaldoVivo } from "@/components/inicio/SaldoVivo";
import { GraficoRitmo } from "@/components/graficos/GraficoRitmo";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { MetasDoMes, type MetaDoMes } from "@/components/inicio/MetasDoMes";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { ResultadoPorGrupo } from "@/components/ResultadoPorGrupo";
import { lerRecorte, noRecorte, paramsDoRecorte, recorteAtivo } from "@/lib/financas/recorte";
import { projetarMes } from "@/lib/financas/projecao";
import { compararCategorias, rotuloComparacao } from "@/lib/financas/comparativo";
import { detetiveDeAssinaturas } from "@/lib/financas/assinaturas";
import { BotaoPerguntar } from "@/components/app/Assistente";
import { AvisosDetetive } from "@/components/inicio/Detetive";
import { AlertaSemData, BotaoAdicionar, EstadoVazio, ProximosPagamentos, type Pagamento } from "@/components/inicio/Interativos";

export const metadata: Metadata = { title: "Visão geral" };

/** Indicador do topo: rótulo pequeno, número grande em mono e uma linha de contexto. */
function Indicador({
  rotulo,
  valor,
  contexto,
  href,
  tom,
  icone: Icone,
  cor,
  className = "",
}: {
  rotulo: string;
  valor: string;
  contexto: string;
  href: string;
  tom?: "alerta" | "perigo";
  icone: LucideIcon;
  cor: string;
  className?: string;
}) {
  return (
    <Link href={href} className={`card group toque relative block overflow-hidden p-4 ${className}`} style={{ "--cor": cor } as React.CSSProperties}>
      <span className="indicador-brilho" aria-hidden />
      <p className="text-texto-2 flex items-center gap-2 text-[12.5px] font-medium">
        <span className="indicador-icone grid size-7 shrink-0 place-items-center rounded-lg">
          <Icone className="size-[15px]" aria-hidden />
        </span>
        <span className="flex-1 truncate">{rotulo}</span>
        <ChevronRight className="text-texto-3 size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </p>
      <p className="valor mt-1.5 text-[22px] leading-tight font-semibold">{valor}</p>
      <p className={`mt-1 text-[12px] ${tom === "perigo" ? "text-perigo" : tom === "alerta" ? "text-alerta" : "text-texto-3"}`}>{contexto}</p>
    </Link>
  );
}

const pct = (f: number) => `${Math.round(f * 100)}%`;

async function Conteudo({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { supabase, perfil, id, empresa, papel } = await exigirUsuario();
  const hoje = hojeISO();
  const sp = await searchParams;
  const mes = mesSelecionado(sp.mes, hoje);
  const recorte = lerRecorte(sp);
  const filtrado = recorteAtivo(recorte);
  const modo = perfil.modo_cartao;
  const { inicio, fim } = limitesDoMes(mes);
  const inicioHistorico = `${deslocarMes(mes, -3)}-01`;

  const [comCanceladas, semDataTodas, recorrencias, { count: totalGeral }, abertosTodos, { data: metasDb }, { data: catsDb }, rotuloFiltro, contas] =
    await Promise.all([
      transacoesDoPeriodo(supabase, inicioHistorico, fim),
      transacoesSemData(supabase),
      listarRecorrencias(supabase),
      supabase.from("transacoes").select("id", { count: "exact", head: true }),
      transacoesDaFila(supabase, "abertos", id),
      supabase.from("metas").select("id, nome, tipo, categoria_id, valor_centavos").order("criado_em"),
      supabase.from("categorias").select("id, nome, cor"),
      rotuloDoRecorte(supabase, recorte),
      filtrado ? [] : saldosDasContas(supabase).catch(() => []),
    ]);
  const abertos = abertosTodos.filter((t) => noRecorte(t, recorte));
  const semData = semDataTodas.filter((t) => noRecorte(t, recorte));
  // Lançamento cancelado não entra em nenhum total.
  const todas = comCanceladas.filter((t) => t.status !== "cancelado" && noRecorte(t, recorte));
  const aPagar = abertos.filter((t) => t.tipo === "saida" || t.tipo === "investimento");
  const aReceber = abertos.filter((t) => t.tipo === "entrada");
  const soma = (l: TransacaoVista[]) => l.reduce((acc, t) => acc + t.valorCentavos, 0);
  const vencidos = abertos.filter((t) => t.vencimento && t.vencimento < hoje).length;
  const aguardando = abertos.filter((t) => t.status === "pendente" || t.status === "em_revisao").length;
  const paramRecorte = paramsDoRecorte(recorte);
  const filaHref = (f: string) => `/transacoes?fila=${f}${paramRecorte && `&${paramRecorte}`}`;
  const doPeriodo = (i: string, f: string) => filtrarPeriodo(todas, i, f) as TransacaoVista[];

  const doMes = doPeriodo(inicio, fim);
  if (!filtrado && doMes.length === 0 && semData.length === 0) {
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
  // Cada categoria contra a média dos 3 meses anteriores; no mês corrente, só até o mesmo dia (comparação justa).
  const diaCorte = mes === hoje.slice(0, 7) ? Number(hoje.slice(8)) : null;
  const comparacoes = compararCategorias(
    top,
    anteriores.map(({ mes: m, movs }) => {
      const l = limitesDoMes(m);
      const fimCorte = diaCorte ? `${m}-${String(Math.min(diaCorte, diasNoMes(m))).padStart(2, "0")}` : l.fim;
      return calcularResumo(filtrarPeriodo(movs, l.inicio, fimCorte), modo).porCategoria;
    }),
  );
  const previsao = mes === hoje.slice(0, 7) ? previsaoDoMes(ritmo, mes, r.saldo) : null;
  // Saldo do mês acumulado dia a dia até hoje (para a projeção e o "pode gastar por dia").
  const diaHoje = mes === hoje.slice(0, 7) ? Number(hoje.slice(8)) : 0;
  const saldoAteDia = Array.from(
    { length: diaHoje },
    (_, i) => calcularResumo(filtrarPeriodo(doMes, inicio, `${mes}-${String(i + 1).padStart(2, "0")}`), modo).saldo,
  );
  // Linha do cartão do saldo: até hoje no mês atual, o mês inteiro nos meses passados.
  const diasDaLinha = diaHoje > 0 ? diaHoje : mes < hoje.slice(0, 7) ? diasNoMes(mes) : 0;
  const serieSaldo =
    diaHoje > 0
      ? saldoAteDia
      : Array.from({ length: diasDaLinha }, (_, i) => calcularResumo(filtrarPeriodo(doMes, inicio, `${mes}-${String(i + 1).padStart(2, "0")}`), modo).saldo);
  // Recorrências, metas, projeção e assinaturas são da empresa toda: com filtro, ficam de fora.
  const detetive = diaHoje > 0 && !filtrado ? detetiveDeAssinaturas(todas, recorrencias, hoje) : null;
  const projecao =
    diaHoje > 0 && !filtrado
      ? projetarMes({
          mes,
          hoje,
          saldoAteDia,
          gastoAindaPrevisto: previsao ? previsao.gastoPrevisto - previsao.gastoAteHoje : 0,
          recorrencias,
        })
      : null;
  const catPorId = new Map((catsDb ?? []).map((c) => [c.id as string, c as { id: string; nome: string; cor: string }]));
  const metas: MetaDoMes[] = (metasDb ?? []).map((m) => {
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
  const pessoas = totaisPorPessoa(doMes).slice(0, 5);
  const risco = riscoCartaoEmDobro(doMes, modo);
  const cores = new Map(doMes.filter((t) => t.categoria).map((t) => [t.categoria!, t.categoriaCor ?? "var(--texto-3)"]));
  const paramMes = mes === hoje.slice(0, 7) ? "" : `mes=${mes}`;
  const comMes = (href: string, extra?: string) => {
    const q = [paramMes, paramRecorte, extra].filter(Boolean).join("&");
    return q ? `${href}?${q}` : href;
  };

  // Próximos 30 dias: contas da equipe em aberto + recorrências ativas + vencimento do cartão
  const limite = somarDias(hoje, 30);
  const pagamentos: Pagamento[] = recorrencias
    .filter((x) => !filtrado && x.ativa && x.proximaData <= limite && x.tipo !== "entrada")
    .slice(0, 5)
    .map((x) => ({
      id: x.id,
      descricao: x.descricao,
      data: x.proximaData,
      rotuloData: x.proximaData < hoje ? `Atrasado · ${rotuloDiaLongo(x.proximaData, hoje)}` : rotuloDiaLongo(x.proximaData, hoje),
      valorCentavos: x.valorCentavos,
      tipo: "recorrencia",
    }));
  if (perfil.cartao_dia_vencimento && !filtrado) {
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

  pagamentos.push(
    ...aPagar
      .filter((t) => t.vencimento && t.vencimento <= limite)
      .map((t) => ({
        id: null,
        descricao: t.descricao,
        data: t.vencimento!,
        rotuloData: t.vencimento! < hoje ? `Vencido · ${rotuloDiaLongo(t.vencimento!, hoje)}` : `Vence ${rotuloDiaLongo(t.vencimento!, hoje).toLowerCase()}`,
        valorCentavos: t.valorCentavos,
        tipo: "fatura" as const,
      })),
  );
  pagamentos.sort((a, b) => a.data.localeCompare(b.data));
  pagamentos.splice(6);

  // Só aparece depois que a pessoa informa o saldo de alguma conta: antes disso o número não quer dizer nada.
  const comSaldo = contas.filter((c) => c.saldoInicial.data && (c.tipo === "corrente" || c.tipo === "carteira"));

  const segmentos = [
    { rotulo: "Gastos", fracao: comp.gasto, cor: "var(--serie-gasto)" },
    { rotulo: "Investido", fracao: comp.investido, cor: "var(--invest)" },
    { rotulo: "Sobrou", fracao: comp.sobra, cor: "var(--entrada)" },
  ].filter((s) => s.fracao > 0);

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3 max-lg:order-1 lg:col-span-12">
        <div>
          <h1 className="titulo-pagina">Visão geral</h1>
          <p className="text-texto-2 text-[13px]">
            {empresa.nome} · {rotuloMes(mes)}
            {rotuloFiltro && <b className="text-texto font-medium"> · {rotuloFiltro}</b>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BotaoPerguntar className="btn btn-secundario btn-sm" />
          {aguardando > 0 && (
            <Link href={filaHref("revisao")} className="btn btn-secundario btn-sm">
              <Inbox className="size-4" aria-hidden /> {aguardando} aguardando aprovação
            </Link>
          )}
        </div>
        <FiltroRecorte className="-mx-4 w-[calc(100%+2rem)] px-4 lg:mx-0 lg:w-full lg:px-0" />
      </header>

      {/* No celular o saldo já está no cartão principal; os outros indicadores viram um trilho que desliza de lado. */}
      <section
        aria-label="Indicadores"
        className="trilho -mx-4 flex gap-3 overflow-x-auto px-4 max-lg:order-3 lg:col-span-12 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0"
      >
        <Indicador
          rotulo={`Saldo de ${nomeMes(mes)}`}
          valor={formatarBRL(r.saldo)}
          contexto={comparacao ?? "Entradas menos gastos e investimentos"}
          href={comMes("/resumo")}
          icone={Wallet}
          cor="var(--marca)"
          className="max-lg:hidden"
        />
        <Indicador
          rotulo="A pagar"
          valor={formatarBRL(soma(aPagar))}
          contexto={vencidos > 0 ? `${vencidos} vencido${vencidos === 1 ? "" : "s"}` : `${aPagar.length} em aberto`}
          tom={vencidos > 0 ? "perigo" : undefined}
          href={filaHref("abertos")}
          icone={ArrowUpRight}
          cor="var(--perigo)"
          className="max-lg:min-w-[160px] max-lg:flex-1"
        />
        <Indicador
          rotulo="A receber"
          valor={formatarBRL(soma(aReceber))}
          contexto={`${aReceber.length} em aberto`}
          href={filaHref("abertos")}
          icone={ArrowDownLeft}
          cor="var(--entrada)"
          className="max-lg:min-w-[160px] max-lg:flex-1"
        />
        <Indicador
          rotulo="Aguardando aprovação"
          valor={String(aguardando)}
          contexto={aguardando ? "Pendentes ou em revisão" : "Nada parado na fila"}
          tom={aguardando ? "alerta" : undefined}
          href={filaHref("revisao")}
          icone={Inbox}
          cor="var(--alerta)"
          className="max-lg:min-w-[160px] max-lg:flex-1"
        />
      </section>

      <div className="min-w-0 space-y-4 max-lg:contents max-lg:space-y-0 lg:col-span-5">
        {/* Saldo */}
        <section className="card cartao-saldo p-5 max-lg:order-2 md:p-6" data-tom={r.saldo < 0 ? "negativo" : "positivo"} aria-labelledby="titulo-saldo">
          <SaldoVivo centavos={r.saldo} serie={serieSaldo} dias={diasNoMes(mes)} nomeMes={nomeMes(mes).toLowerCase()}>
            {comparacao && (
              <p className={`mt-1 flex items-center gap-1 text-[13px] ${subiu ? "text-entrada" : "text-texto-2"}`}>
                {subiu ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />}
                <span className="valor">{comparacao}</span>
              </p>
            )}
          </SaldoVivo>

          {/* A letra encolhe para os três caberem inteiros; se ainda assim não couber, quebra a linha (nunca corta o valor). */}
          <div className="saldo-caixa border-borda relative mt-5 border-t pt-4">
            <dl
              className="saldo-trio flex flex-wrap justify-between gap-x-3 gap-y-2"
              style={{ "--letras": [r.entradas, r.saidas, r.investido].reduce((n, v) => n + formatarBRL(v).length, 0) } as React.CSSProperties}
            >
              {(
                [
                  ["Entradas", r.entradas],
                  ["Gastos", r.saidas],
                  ["Investido", r.investido],
                ] as const
              ).map(([rotulo, v]) => (
                <div key={rotulo} className="min-w-0">
                  <dt className="text-texto-3 text-[12px]">{rotulo}</dt>
                  <dd className="valor mt-0.5 font-semibold">{formatarBRL(v)}</dd>
                </div>
              ))}
            </dl>
          </div>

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
                  <span key={s.rotulo} className="barra-cresce h-full" style={{ width: `${s.fracao * 100}%`, background: s.cor }} />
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

        {comSaldo.length > 0 && (
          <Link href="/contas" className="card group toque flex items-center gap-3 p-4 max-lg:order-2">
            <Landmark className="text-texto-2 size-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">Saldo nas contas</span>
              <span className="text-texto-3 block truncate text-[12px]">{comSaldo.map((c) => c.nome).join(", ")}</span>
            </span>
            <span className="valor shrink-0 text-[16px] font-semibold">{formatarBRL(comSaldo.reduce((s, c) => s + c.saldo, 0))}</span>
            <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
          </Link>
        )}

        {risco && (
          <div role="alert" className="card flex gap-3 p-4 text-[13px] max-lg:order-4">
            <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
            <p>
              Você lançou compras no crédito <b>e</b> o pagamento da fatura. No modo “só pela fatura”, o gasto pode estar contado duas vezes.{" "}
              <Link href="/ajustes#cartao" className="font-medium underline">
                Revisar
              </Link>
            </p>
          </div>
        )}

        <div className="empty:hidden max-lg:order-4">
          <AlertaSemData itens={semData} />
        </div>

        {!filtrado && (
          <div className="empty:hidden max-lg:order-4">
            <MetasDoMes
              previsao={previsao}
              projecao={projecao}
              diaHoje={diaHoje}
              metas={metas}
              nomeDoMes={nomeMes(mes).toLowerCase()}
              podeEditar={papel !== "visualizador"}
              mes={mes}
            />
          </div>
        )}

        {!recorte.empreendimento && (
          <ResultadoPorGrupo
            por="empreendimento"
            movs={doMes}
            modo={modo}
            limite={5}
            link={(id) => comMes("/", `empreendimento=${id}`)}
            className="max-lg:order-4"
          />
        )}

        {detetive && (detetive.aumentos.length > 0 || detetive.parecidas.length > 0) && (
          <section className="card p-4 max-lg:order-4" aria-label="Avisos sobre assinaturas">
            <AvisosDetetive d={detetive} limite={2} />
            <Link href="/resumo#titulo-assinaturas" className="text-marca mt-1 flex min-h-11 items-center text-[13px] font-medium hover:underline md:min-h-9">
              Ver assinaturas e contas fixas
            </Link>
          </section>
        )}

        {/* Ritmo */}
        {ritmo.diaReferencia > 0 && (
          <section className="card p-5 max-lg:order-6">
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
          <section className="card p-5 max-lg:order-6" aria-labelledby="titulo-cat">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="titulo-cat" className="titulo-secao">
                Onde a empresa mais gastou?
              </h2>
              <Link href={comMes("/resumo")} className="text-texto-2 hover:text-texto -my-3 flex min-h-11 items-center px-1 text-[13px]">
                Ver resumo
              </Link>
            </div>
            <ul className="-mx-2">
              {top.map((c) => {
                const f = r.saidas > 0 ? c.total / r.saidas : 0;
                const cor = cores.get(c.categoria) ?? "var(--texto-3)";
                const comp = comparacoes.get(c.categoria);
                const rotulo = comp ? rotuloComparacao(comp) : null;
                return (
                  <li key={c.categoria}>
                    <Link
                      href={comMes("/transacoes", `categoria=${encodeURIComponent(c.categoria)}`)}
                      className="group hover:bg-superficie-2 toque block rounded-lg px-2 py-2.5"
                    >
                      <div className="flex items-center gap-2 text-[14px]">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                        <span className="valor font-medium">{formatarBRL(c.total)}</span>
                        <span className="tabular text-texto-3 w-10 text-right text-[12px]">{pct(f)}</span>
                        <ChevronRight className="text-texto-3 size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </div>
                      <div className="bg-superficie-2 relative mt-1.5 mr-14 ml-4 h-1.5 rounded-full">
                        <div className="barra-cresce h-full rounded-full" style={{ width: `${Math.max(2, f * 100)}%`, background: cor }} />
                        {/* Risquinho: onde ficaria a média dos meses anteriores */}
                        {comp?.tipo === "media" && r.saidas > 0 && (
                          <span
                            className="bg-texto-2 absolute -top-1 h-3.5 w-0.5 rounded-full"
                            style={{ left: `${Math.min(100, (comp.media / r.saidas) * 100)}%` }}
                            aria-hidden
                          />
                        )}
                      </div>
                      {rotulo && (
                        <p
                          className={`mt-1 ml-4 flex items-center gap-1 text-[12px] ${rotulo.tom === "acima" ? "text-alerta" : rotulo.tom === "abaixo" ? "text-entrada" : "text-texto-3"}`}
                        >
                          {rotulo.tom === "acima" ? (
                            <ArrowUp className="size-3" aria-hidden />
                          ) : rotulo.tom === "abaixo" ? (
                            <ArrowDown className="size-3" aria-hidden />
                          ) : null}
                          {rotulo.texto}
                          {comp?.tipo === "media" && <span className="text-texto-3 valor">· média {formatarBRL(Math.round(comp.media))}</span>}
                        </p>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Pessoas */}
        {pessoas.length > 0 && (
          <section className="card p-5 max-lg:order-6" aria-labelledby="titulo-pessoas">
            <h2 id="titulo-pessoas" className="titulo-secao mb-3">
              Fornecedores e clientes
            </h2>
            <ul className="-mx-2">
              {pessoas.map((p) => (
                <li key={p.pessoa}>
                  <Link
                    href={comMes("/transacoes", `pessoa=${encodeURIComponent(p.pessoa)}`)}
                    className="hover:bg-superficie-2 toque flex min-h-11 items-center gap-3 rounded-lg px-2 py-2"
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

        <div className="empty:hidden max-lg:order-6">{(!filtrado || pagamentos.length > 0) && <ProximosPagamentos itens={pagamentos} />}</div>
      </div>

      {/* Últimos lançamentos */}
      <section className="min-w-0 max-lg:order-5 lg:col-span-7" aria-labelledby="titulo-ultimos">
        <div className="mb-3 flex items-center justify-between gap-3 px-2 md:px-3">
          <h2 id="titulo-ultimos" className="titulo-secao">
            Últimos lançamentos
          </h2>
          <BotaoAdicionar className="btn btn-secundario btn-sm md:hidden" />
        </div>
        {doMes.length ? (
          <ListaTransacoes transacoes={doMes.slice(0, 10)} hoje={hoje} modo={modo} />
        ) : (
          <p className="text-texto-2 px-3 text-[14px]">
            Nenhum lançamento com data em {nomeMes(mes)}
            {filtrado ? " com esse filtro" : ""}.
          </p>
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
