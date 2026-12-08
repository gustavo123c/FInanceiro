import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import type { Metadata } from "next";
import { exigirUsuario, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { limitesDoMes, mesSelecionado, rotuloMes } from "@/lib/financas/periodo";
import { TelaTransacoes } from "@/components/transacoes/TelaTransacoes";

export const metadata: Metadata = { title: "Transações" };

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 80) : undefined);

async function Conteudo({ searchParams }: { searchParams: PageProps<"/transacoes">["searchParams"] }) {
  const { supabase, perfil } = await exigirUsuario();
  const hoje = hojeISO();
  const sp = await searchParams;
  const mes = mesSelecionado(sp.mes, hoje);
  const { inicio, fim } = limitesDoMes(mes);
  const [doMes, semData] = await Promise.all([transacoesDoPeriodo(supabase, inicio, fim), transacoesSemData(supabase)]);

  return (
    <TelaTransacoes
      key={`${mes}|${texto(sp.q) ?? ""}|${texto(sp.categoria) ?? ""}|${texto(sp.pessoa) ?? ""}`}
      transacoes={[...semData, ...doMes]}
      hoje={hoje}
      modo={perfil.modo_cartao}
      mes={mes}
      rotuloMes={rotuloMes(mes)}
      inicial={{ q: texto(sp.q), categoria: texto(sp.categoria), pessoa: texto(sp.pessoa), focar: sp.buscar === "1" }}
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
