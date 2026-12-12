import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario, transacoesDoPeriodo } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { deslocarMes, limitesDoMes, nomeMes } from "@/lib/financas/periodo";
import { montarRetrospectiva } from "@/lib/financas/retrospectiva";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Stories } from "@/components/retrospectiva/Stories";

export const metadata: Metadata = { title: "Retrospectiva" };

/** Mês da retrospectiva: o da URL; senão, nos primeiros 7 dias o mês que acabou, depois o atual. */
function mesDaRetrospectiva(param: unknown, hoje: string) {
  if (typeof param === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param <= hoje.slice(0, 7)) return param;
  return Number(hoje.slice(8)) <= 7 ? deslocarMes(hoje.slice(0, 7), -1) : hoje.slice(0, 7);
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/retrospectiva">["searchParams"] }) {
  const { supabase, perfil } = await exigirUsuario();
  const hoje = hojeISO();
  const mes = mesDaRetrospectiva((await searchParams).mes, hoje);
  const anterior = deslocarMes(mes, -1);
  const todas = (await transacoesDoPeriodo(supabase, limitesDoMes(anterior).inicio, limitesDoMes(mes).fim)).filter((t) => t.status !== "cancelado");
  const r = montarRetrospectiva(
    todas,
    todas.filter((t) => t.data?.startsWith(anterior)),
    mes,
    perfil.modo_cartao,
  );
  const nome = nomeMes(mes).toLowerCase();
  if (!r)
    return (
      <div className="card vazio">
        <p className="font-medium">Ainda não há lançamentos em {nome}.</p>
        <Link href="/resumo" className="btn btn-secundario mt-3">
          Voltar aos relatórios
        </Link>
      </div>
    );
  return (
    <>
      <h1 className="sr-only">Retrospectiva de {nome}</h1>
      <Stories r={r} nomeMes={nome} voltar="/resumo" />
    </>
  );
}

export default function Pagina({ searchParams }: PageProps<"/retrospectiva">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
