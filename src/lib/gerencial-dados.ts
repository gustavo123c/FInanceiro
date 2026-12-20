// Busca no banco o que o painel, os relatórios e as contas a pagar e receber mostram. Um carregador só para os três.
import type { usuarioAtual } from "@/lib/supabase/server";
import { lerTransacoes, saldosDasContas } from "@/lib/dados";
import {
  classificar,
  contasDeCaixa,
  contasDoFiltro,
  fluxoDeCaixa,
  noPeriodo,
  passaNoFiltro,
  resumoGerencial,
  STATUS_ABERTOS,
  type Contas,
  type FiltroGerencial,
  type LinhaGerencial,
} from "@/lib/financas/gerencial";
import type { ModoCartao } from "@/lib/financas/tipos";
import type { TransacaoVista } from "@/lib/tipos-app";

type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

const abertos = `(${STATUS_ABERTOS.join(",")})`;

export async function carregarGerencial(supabase: Cliente, f: FiltroGerencial, modo: ModoCartao, hoje: string) {
  const de = f.inicio < hoje ? f.inicio : hoje; // período futuro: o previsto até lá entra no saldo inicial
  const ateSaldo = f.fim < hoje ? f.fim : hoje;
  const [contas, contasNoFim, doPeriodo, atrasadas] = await Promise.all([
    saldosDasContas(supabase, undefined, { arquivadas: true }),
    ateSaldo === hoje ? null : saldosDasContas(supabase, undefined, { arquivadas: true, data: ateSaldo }),
    lerTransacoes(supabase, (q) => q.neq("status", "cancelado").or(`and(data.gte.${de},data.lte.${f.fim}),and(vencimento.gte.${de},vencimento.lte.${f.fim})`)),
    // Em aberto que já tinham vencido antes do período: não entram nele, mas a tela avisa.
    lerTransacoes(supabase, (q) => q.or(`and(status.in.${abertos},vencimento.lt.${de}),and(status.in.${abertos},vencimento.is.null,data.lt.${de})`)),
  ]);
  const daConta = contasDoFiltro(contas, f);
  const filtrar = (ts: TransacaoVista[]) =>
    ts
      .filter((t) => passaNoFiltro(t, f, daConta))
      .map((t) => classificar(t, modo, hoje))
      .filter((l): l is LinhaGerencial => !!l);
  const todas = filtrar(doPeriodo);
  const linhas = todas.filter((l) => noPeriodo(l, f)).sort((a, b) => a.ref.localeCompare(b.ref) || a.t.criadoEm.localeCompare(b.t.criadoEm));

  const caixa = contasDeCaixa(contas, f);
  const somaDoCaixa = (lista: typeof contas) => lista.filter((c) => caixa.has(c.id)).reduce((s, c) => s + c.saldo, 0);
  // Saldo é da conta inteira: não dá para dizer quanto dele é de uma categoria ou de uma obra.
  const semSaldo = !!(f.categoria || f.centro || f.empreendimento);
  const antes = (tipo: "saida" | "entrada"): Contas => {
    const l = filtrar(atrasadas).filter((x) => x.t.tipo === tipo && x.ref < f.inicio);
    return { quantidade: l.length, total: l.reduce((s, x) => s + x.t.valorCentavos, 0) };
  };
  return {
    contas,
    linhas,
    resumo: resumoGerencial(linhas, hoje),
    fluxo: fluxoDeCaixa(todas, caixa, f, semSaldo ? null : somaDoCaixa(contasNoFim ?? contas), hoje),
    /** Hoje, nas contas de caixa do filtro */
    saldoHoje: semSaldo ? null : somaDoCaixa(contas),
    vencidasAntes: { pagar: antes("saida"), receber: antes("entrada") },
  };
}

export type DadosGerenciais = Awaited<ReturnType<typeof carregarGerencial>>;
