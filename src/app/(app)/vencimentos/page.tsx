import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { Destaque } from "@/components/ui/Destaque";
import { Recolher } from "@/components/ui/Recolher";
import { TrilhoAbas } from "@/components/ui/TrilhoAbas";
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
    <div className="mx-auto max-w-[900px] space-y-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">A pagar e a receber</h1>
        </div>
        <BotaoNovaConta tipo={tipo} hoje={hoje} />
      </div>

      <TrilhoAbas rotulo="Tipo" atual={tipo} marca="pilula" className="bg-superficie-2 grid max-w-xs grid-cols-2 gap-1 rounded-[10px] p-1">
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
            className={`relative flex h-11 items-center justify-center rounded-lg text-[14px] font-medium md:h-9 ${ativo ? "text-texto" : "text-texto-2 hover:text-texto"}`}
          >
            {r}
          </Link>
        ))}
      </TrilhoAbas>

      <Destaque rotulo="Em aberto" centavos={total(emAberto)}>
        {vencidas.length > 0 ? (
          <span className="text-perigo">
            <span className="valor">{formatarBRL(total(vencidas))}</span> já {vencidas.length === 1 ? "venceu" : "venceram"}.
          </span>
        ) : semana.length > 0 ? null : (
          "Nada vence nos próximos 7 dias."
        )}{" "}
        {semana.length > 0 && (
          <>
            <span className="valor">{formatarBRL(total(semana))}</span> {semana.length === 1 ? "vence" : "vencem"} em até 7 dias.
          </>
        )}
      </Destaque>

      <div>
        <Recolher
          resumo={[rotulos[situacao], porMes && rotuloMes(mes).toLowerCase(), recorteAtivo(recorte) && "com filtro"].filter(Boolean).join(" · ")}
          aberto={porMes}
        >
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
          {porMes && <p className="text-texto-2 text-[14px]">Mostrando {rotuloMes(mes)}. Troque o mês no alto da página.</p>}
        </Recolher>

        <ListaContas
          contas={lista}
          tipo={tipo}
          hoje={hoje}
          vazio={
            recorteAtivo(recorte) ? "Nenhuma conta com esses filtros" : situacao === "abertas" ? "Nada em aberto por aqui" : "Nenhuma conta nessa situação"
          }
          explicar={!recorteAtivo(recorte) && situacao === "abertas"}
        />
      </div>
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
