import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { PlanoParaOAzul } from "@/components/planejar/PlanoParaOAzul";
import { exigirComDados, listarRecorrencias, saldosDasContas, transacoesDoPeriodo } from "@/lib/dados";
import { calcularResumo, filtrarPeriodo } from "@/lib/financas/calculos";
import { hojeISO, inicioDoMes, somarDias } from "@/lib/financas/datas";
import { baseDoPlano, corteQueBasta, DIAS_DO_PLANO } from "@/lib/financas/plano";

export const metadata: Metadata = { title: "Plano para o azul" };

async function Conteudo() {
  await io(); // o relógio só depois daqui
  const hoje = hojeISO();
  const {
    perfil,
    dados: [todas, recorrencias, contas],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      transacoesDoPeriodo(supabase, somarDias(hoje, -DIAS_DO_PLANO), hoje),
      listarRecorrencias(supabase),
      saldosDasContas(supabase).catch(() => []), // sem o saldo das contas, vale o do mês
    ]),
  );
  const modo = perfil.modo_cartao;
  const movs = todas.filter((t) => t.status === "pago");
  // O mesmo ponto de partida da previsão na Visão geral.
  const comSaldo = contas.filter((c) => c.saldoInicial.data && (c.tipo === "corrente" || c.tipo === "carteira"));
  const saldo = comSaldo.length ? comSaldo.reduce((s, c) => s + c.saldo, 0) : calcularResumo(filtrarPeriodo(movs, inicioDoMes(hoje), hoje), modo).saldo;
  const base = baseDoPlano(movs, recorrencias, hoje, modo);
  return (
    <div className="mx-auto max-w-[760px] space-y-6">
      <div>
        <h1 className="titulo-pagina">Plano para o azul</h1>
        <p className="text-texto-2 text-[13px]">Uma conta feita com os seus próprios gastos.</p>
      </div>
      {base ? (
        <PlanoParaOAzul base={base} saldo={saldo} doMes={!comSaldo.length} hoje={hoje} sugerido={corteQueBasta(base, saldo, hoje)} />
      ) : (
        <p className="painel text-texto-2 text-[15px]">Ainda não dá para montar o plano. Lance seus gastos por pelo menos uma semana e volte aqui.</p>
      )}
    </div>
  );
}

export default function PaginaPlano() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
