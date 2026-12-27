import "server-only";
import { somarDias } from "@/lib/financas/datas";
import { type Cliente, semErro } from "./sessao";
import { lerTransacoes } from "./transacoes";

/** Os lançamentos do cartão dos últimos dois meses em diante (com as parcelas que ainda vão cair) e quais contas são de cartão. */
export async function lerCartao(supabase: Cliente, hoje: string) {
  const { data } = semErro(await supabase.from("contas").select("id").eq("tipo", "cartao").returns<{ id: string }[]>(), "contas de cartão");
  const ids = (data ?? []).map((c) => c.id);
  const filtro = ["forma_pagamento.eq.credito", ...(ids.length ? [`conta_id.in.(${ids.join(",")})`] : [])].join(",");
  const movs = await lerTransacoes(supabase, (q) => q.or(filtro).neq("status", "cancelado").gte("data", somarDias(hoje, -65)));
  return { cartoes: new Set(ids), movs };
}
