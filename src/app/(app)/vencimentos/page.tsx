import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { BotaoNovaConta, ListaContas } from "@/components/vencimentos/ListaContas";
import { exigirComDados, lerTransacoes, saldosDasContas } from "@/lib/dados";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { contasDoFiltro, dataReferencia, ehContaAPagarOuReceber, passaNoFiltro, situacaoDe, STATUS_ABERTOS } from "@/lib/financas/gerencial";
import { limitesDoMes, mesSelecionado, rotuloMes } from "@/lib/financas/periodo";
import { CAMPOS_GERENCIAIS, lerRecorte, paramsDoRecorte, recorteAtivo } from "@/lib/financas/recorte";

export const metadata: Metadata = { title: "A pagar e a receber" };

const SITUACOES = ["abertas", "vencidas", "pagas", "canceladas", "todas"] as const;
type Filtro = (typeof SITUACOES)[number];

async function Conteudo({ searchParams }: { searchParams: PageProps<"/vencimentos">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só depois daqui
  const hoje = hojeISO();
  const tipo = sp.tipo === "receber" ? "entrada" : "saida";
  const situacao: Filtro = SITUACOES.find((s) => s === sp.situacao) ?? "abertas";
  const mes = mesSelecionado(sp.mes, hoje);
  const { inicio, fim } = limitesDoMes(mes);
  const recorte = lerRecorte(sp, CAMPOS_GERENCIAIS);

  const {
    dados: [contas, abertas, doMes],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      saldosDasContas(supabase, undefined, { arquivadas: true }),
      lerTransacoes(supabase, (q) => q.eq("tipo", tipo).in("status", STATUS_ABERTOS)),
      situacao === "abertas" || situacao === "vencidas"
        ? []
        : lerTransacoes(supabase, (q) => q.eq("tipo", tipo).or(`and(data.gte.${inicio},data.lte.${fim}),and(vencimento.gte.${inicio},vencimento.lte.${fim})`)),
    ]),
  );
  const daConta = contasDoFiltro(contas, recorte);
  const ref = (t: (typeof abertas)[number]) => dataReferencia(t) ?? "9999";
  const emAberto = abertas.filter((t) => passaNoFiltro(t, recorte, daConta)).sort((a, b) => ref(a).localeCompare(ref(b)));
  const noMes = doMes
    .filter((t) => ehContaAPagarOuReceber(t) && passaNoFiltro(t, recorte, daConta) && ref(t) >= inicio && ref(t) <= fim)
    .sort((a, b) => ref(a).localeCompare(ref(b)));
  const lista = {
    abertas: emAberto,
    vencidas: emAberto.filter((t) => situacaoDe(t, hoje) === "vencida"),
    pagas: noMes.filter((t) => t.status === "pago"),
    canceladas: noMes.filter((t) => t.status === "cancelado"),
    todas: noMes,
  }[situacao];

  const total = (ts: typeof abertas) => ts.reduce((s, t) => s + t.valorCentavos, 0);
  const vencidas = emAberto.filter((t) => situacaoDe(t, hoje) === "vencida");
  const semana = emAberto.filter((t) => ref(t) >= hoje && ref(t) <= somarDias(hoje, 7));
  const cartoes = [
    ["Vencidas", vencidas, vencidas.length > 0 ? "text-perigo" : ""],
    ["Até 7 dias", semana, ""],
    ["Em aberto", emAberto, ""],
  ] as const;

  const link = (mudar: { tipo?: string; situacao?: string }) => {
    const q = new URLSearchParams(paramsDoRecorte(recorte));
    if (typeof sp.mes === "string") q.set("mes", sp.mes);
    const t = mudar.tipo ?? (tipo === "entrada" ? "receber" : "pagar");
    const s = mudar.situacao ?? situacao;
    if (t === "receber") q.set("tipo", t);
    if (s !== "abertas") q.set("situacao", s);
    return `/vencimentos${q.size ? `?${q}` : ""}`;
  };
  const rotulos: Record<Filtro, string> = {
    abertas: "Em aberto",
    vencidas: "Vencidas",
    pagas: tipo === "saida" ? "Pagas" : "Recebidas",
    canceladas: "Canceladas",
    todas: "Todas",
  };
  const porMes = situacao !== "abertas" && situacao !== "vencidas";

  return (
    <div className="mx-auto max-w-[1000px] space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3 md:items-end">
        <div>
          <h1 className="titulo-pagina">A pagar e a receber</h1>
          <p className="text-texto-2 text-[13px] max-md:hidden">O que vence, o que já venceu e o que foi pago.</p>
        </div>
        <BotaoNovaConta tipo={tipo} hoje={hoje} />
      </div>

      <nav aria-label="Tipo" className="bg-superficie-2 grid max-w-sm grid-cols-2 gap-1 rounded-[10px] p-1">
        {(
          [
            ["pagar", "A pagar", tipo === "saida"],
            ["receber", "A receber", tipo === "entrada"],
          ] as const
        ).map(([v, r, ativo]) => (
          <Link
            key={v}
            href={link({ tipo: v })}
            aria-current={ativo ? "page" : undefined}
            className={`flex h-11 items-center justify-center rounded-lg text-[14px] font-medium md:h-9 ${ativo ? "bg-superficie text-texto shadow-sm" : "text-texto-2 hover:text-texto"}`}
          >
            {r}
          </Link>
        ))}
      </nav>

      <section aria-label="Resumo" className="faixa grid grid-cols-3 max-md:gap-x-3">
        {cartoes.map(([rotulo, ts, cor]) => (
          <div key={rotulo} className="painel min-w-0">
            <p className="text-texto-2 text-[12.5px]">{rotulo}</p>
            <p className={`valor mt-1 text-[15px] font-medium md:text-[24px] ${cor}`}>{formatarBRL(total(ts))}</p>
            <p className="text-texto-3 text-[12px]">
              {ts.length} {ts.length === 1 ? "conta" : "contas"}
            </p>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <nav aria-label="Situação" className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {SITUACOES.map((s) => (
            <Link
              key={s}
              href={link({ situacao: s })}
              scroll={false}
              className="chip shrink-0"
              data-ativo={s === situacao}
              aria-current={s === situacao ? "true" : undefined}
            >
              {rotulos[s]}
            </Link>
          ))}
        </nav>
        <FiltroRecorte campos={CAMPOS_GERENCIAIS} className="-mx-4 px-4 md:mx-0 md:px-0" />
        {porMes && <p className="text-texto-3 w-full text-[13px]">Mostrando {rotuloMes(mes)}. Troque o mês no alto da página.</p>}
      </div>

      <ListaContas
        contas={lista}
        tipo={tipo}
        hoje={hoje}
        vazio={recorteAtivo(recorte) ? "Nenhuma conta com esses filtros" : situacao === "abertas" ? "Nada em aberto por aqui" : "Nenhuma conta nessa situação"}
        explicar={!recorteAtivo(recorte) && situacao === "abertas"}
      />
    </div>
  );
}

export default function PaginaVencimentos({ searchParams }: PageProps<"/vencimentos">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
