import { io } from "next/cache";
import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import type { Metadata } from "next";
import { exigirComDados, transacoesDaFila, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { lerRecorte, paramsDoRecorte } from "@/lib/financas/recorte";
import { limitesDoMes, mesSelecionado, rotuloMes } from "@/lib/financas/periodo";
import type { Fila } from "@/components/transacoes/AbasFilas";
import { TelaTransacoes } from "@/components/transacoes/TelaTransacoes";

export const metadata: Metadata = { title: "Lançamentos" };
const FILAS: Fila[] = ["espera", "revisao", "meus", "abertos"];

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 80) : undefined);

async function Conteudo({ searchParams }: { searchParams: PageProps<"/transacoes">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só vale depois daqui: a partir deste ponto roda a cada visita
  const hoje = hojeISO();
  const mes = mesSelecionado(sp.mes, hoje);
  const { inicio, fim } = limitesDoMes(mes);
  const fila = FILAS.find((f) => f === sp.fila) ?? null;
  const {
    perfil,
    dados: [doMes, semData],
  } = await exigirComDados(({ supabase, id }) =>
    Promise.all(fila ? [transacoesDaFila(supabase, fila, id), []] : [transacoesDoPeriodo(supabase, inicio, fim), transacoesSemData(supabase)]),
  );

  return (
    <TelaTransacoes
      key={`${fila}|${mes}|${texto(sp.q) ?? ""}|${texto(sp.categoria) ?? ""}|${texto(sp.pessoa) ?? ""}|${paramsDoRecorte(lerRecorte(sp))}`}
      fila={fila}
      transacoes={[...semData, ...doMes]}
      hoje={hoje}
      modo={perfil.modo_cartao}
      mes={mes}
      rotuloMes={rotuloMes(mes)}
      inicial={{ q: texto(sp.q), categoria: texto(sp.categoria), pessoa: texto(sp.pessoa), focar: sp.buscar === "1", recorte: lerRecorte(sp) }}
    />
  );
}

export default function Transacoes({ searchParams }: PageProps<"/transacoes">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
