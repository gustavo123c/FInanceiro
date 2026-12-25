import type { z } from "zod";
import type { Lancamento } from "@/lib/api/contrato";
import { Recusa, rota } from "@/lib/api/v1";
import { calcularResumo } from "@/lib/financas/calculos";
import { limitesDoMes } from "@/lib/financas/periodo";

type L = z.infer<typeof Lancamento>;

/** Os totais do mês, com a mesma conta da Visão geral. */
export const GET = rota(async ({ req, hoje, banco, contexto }) => {
  const mes = req.nextUrl.searchParams.get("mes") ?? hoje.slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Recusa(422, "mes: use o formato 2026-12.");
  const { inicio, fim } = limitesDoMes(mes);
  const { modo_cartao } = await contexto();
  const todos: L[] = [];
  for (let cursor = {}; ;) {
    const pagina = await banco<L[]>("api_lancamentos", { p_filtro: { de: inicio, ate: fim, limite: 1000, ...cursor } });
    todos.push(...pagina);
    if (pagina.length < 1000) break;
    const ultimo = pagina.at(-1)!;
    cursor = { cursor_data: ultimo.data, cursor_id: ultimo.id };
  }
  const r = calcularResumo(
    todos.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      valorCentavos: l.valor_centavos,
      data: l.data,
      descricao: l.descricao,
      categoria: l.categoria?.nome ?? null,
      pessoa: l.pessoa?.nome ?? null,
      ehPagamentoFatura: l.pagamento_de_fatura,
      reembolsoDeId: l.reembolso_de_id,
    })),
    modo_cartao,
  );
  return {
    corpo: {
      mes,
      entradas_centavos: r.entradas,
      gastos_centavos: r.saidas,
      investido_centavos: r.investido,
      sobrou_centavos: r.saldo,
      por_categoria: r.porCategoria.map((c) => ({ categoria: c.categoria, total_centavos: c.total })),
    },
  };
});
