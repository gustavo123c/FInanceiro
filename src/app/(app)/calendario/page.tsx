import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { EsqueletoPagina } from "@/components/Esqueleto";
import "@/components/planejar/planejar.css";
import { CalendarioDoDinheiro } from "@/components/planejar/CalendarioDoDinheiro";
import { exigirComDados, lerTransacoes, listarRecorrencias, transacoesDoPeriodo } from "@/lib/dados";
import { calendarioDoMes } from "@/lib/financas/calendario";
import { hojeISO } from "@/lib/financas/datas";
import { STATUS_ABERTOS } from "@/lib/financas/gerencial";
import { limitesDoMes, mesSelecionado, rotuloMes } from "@/lib/financas/periodo";

export const metadata: Metadata = { title: "Calendário" };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/calendario">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só depois daqui
  const hoje = hojeISO();
  const mes = mesSelecionado(sp.mes, hoje);
  const { inicio, fim } = limitesDoMes(mes);
  const {
    perfil,
    dados: [doMes, abertos, recorrencias],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([transacoesDoPeriodo(supabase, inicio, fim), lerTransacoes(supabase, (q) => q.in("status", STATUS_ABERTOS)), listarRecorrencias(supabase)]),
  );
  const calendario = calendarioDoMes({
    mes,
    hoje,
    movs: doMes.filter((t) => t.status === "pago"),
    emAberto: abertos.map((t) => ({ descricao: t.descricao, valorCentavos: t.valorCentavos, tipo: t.tipo, vencimento: t.vencimento ?? t.data })),
    recorrencias,
    modo: perfil.modo_cartao,
  });
  return (
    <div className="mx-auto max-w-[1000px] space-y-6">
      <div>
        <h1 className="titulo-pagina">Calendário</h1>
        <p className="text-texto-2 text-[13px]">
          O que entra, o que sai e quanto sobra de {rotuloMes(mes).toLowerCase()} em cada dia. Só conta o que está lançado e as contas fixas.
        </p>
      </div>
      <CalendarioDoDinheiro key={mes} {...calendario} hoje={hoje} />
    </div>
  );
}

export default function PaginaCalendario({ searchParams }: PageProps<"/calendario">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
