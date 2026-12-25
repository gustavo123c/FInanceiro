import "server-only";
import { registrarErro } from "@/lib/seguranca";
import { hojeISO } from "@/lib/financas/datas";
import type { ContaComSaldo } from "@/lib/tipos-app";
import type { Cliente } from "./sessao";

type LinhaSaldo = {
  conta_id: string;
  saldo: number;
  movimentos: number;
  banco_saldo: number | null;
  banco_data: string | null;
  saldo_no_dia_do_banco: number | null;
  a_conferir: number;
};

/** Contas ativas com o saldo de hoje (ou de outra data). Com contaId, só ela (mesmo arquivada). */
export async function saldosDasContas(supabase: Cliente, contaId?: string, opcoes: { arquivadas?: boolean; data?: string } = {}): Promise<ContaComSaldo[]> {
  const q = supabase.from("contas").select("id, nome, tipo, titular_id, saldo_inicial_centavos, saldo_inicial_data").order("criado_em");
  const [contas, saldos] = await Promise.all([
    contaId ? q.eq("id", contaId) : opcoes.arquivadas ? q : q.eq("arquivada", false),
    supabase.rpc("saldos_das_contas", { p_hoje: opcoes.data ?? hojeISO() }).returns<LinhaSaldo[]>(),
  ]);
  if (contas.error || saldos.error) {
    registrarErro("saldo das contas", contas.error ?? saldos.error);
    throw new Error("Não foi possível calcular o saldo das contas.");
  }
  const porConta = new Map((saldos.data as LinhaSaldo[]).map((s) => [s.conta_id, s]));
  return contas.data.map((c) => {
    const s = porConta.get(c.id);
    return {
      id: c.id,
      nome: c.nome,
      tipo: c.tipo,
      titularId: c.titular_id,
      saldo: Number(s?.saldo ?? 0),
      movimentos: Number(s?.movimentos ?? 0),
      saldoInicial: { centavos: Number(c.saldo_inicial_centavos), data: c.saldo_inicial_data },
      banco: s?.banco_data ? { saldo: Number(s.banco_saldo), data: s.banco_data, saldoNoDia: Number(s.saldo_no_dia_do_banco) } : null,
      aConferir: Number(s?.a_conferir ?? 0),
    };
  });
}
