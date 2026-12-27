// Busca no banco o que o painel, os relatórios e as contas a pagar e receber mostram. Um carregador só para os três.
import type { usuarioAtual } from "@/lib/supabase/server";
import { lerTransacoes, saldosDasContas } from "@/lib/dados";
import {
  classificar,
  contasDeCaixa,
  contasDoFiltro,
  fluxoDeCaixa,
  folegoDoCaixa,
  noPeriodo,
  passaNoFiltro,
  resumoGerencial,
  STATUS_ABERTOS,
  type Contas,
  type FiltroGerencial,
  type Folego,
  type LinhaGerencial,
} from "@/lib/financas/gerencial";
import { dataReal, formatarData, somarDias } from "@/lib/financas/datas";
import { PERIODOS, ehMes, intervaloDoPeriodo, mesSelecionado, rotuloMes, type Periodo } from "@/lib/financas/periodo";
import { CAMPOS_GERENCIAIS, lerRecorte, paramsDoRecorte, type Recorte } from "@/lib/financas/recorte";
import type { ModoCartao } from "@/lib/financas/tipos";
import type { TransacaoVista } from "@/lib/tipos-app";

type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

const abertos = `(${STATUS_ABERTOS.join(",")})`;

export async function carregarGerencial(supabase: Cliente, f: FiltroGerencial, modoCartao: ModoCartao | PromiseLike<ModoCartao>, hoje: string) {
  const de = f.inicio < hoje ? f.inicio : hoje; // período futuro: o previsto até lá entra no saldo inicial
  const ateSaldo = f.fim < hoje ? f.fim : hoje;
  const [contas, contasNoFim, doPeriodo, atrasadas, modo] = await Promise.all([
    saldosDasContas(supabase, undefined, { arquivadas: true }),
    ateSaldo === hoje ? null : saldosDasContas(supabase, undefined, { arquivadas: true, data: ateSaldo }),
    lerTransacoes(supabase, (q) => q.neq("status", "cancelado").or(`and(data.gte.${de},data.lte.${f.fim}),and(vencimento.gte.${de},vencimento.lte.${f.fim})`)),
    // Em aberto que já tinham vencido antes do período: não entram nele, mas a tela avisa.
    lerTransacoes(supabase, (q) => q.or(`and(status.in.${abertos},vencimento.lt.${de}),and(status.in.${abertos},vencimento.is.null,data.lt.${de})`)),
    modoCartao,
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
    /** Falta o saldo inicial de alguma conta: o número é só a soma do que foi lançado, e não o dinheiro que existe. */
    semSaldoInicial: contas.filter((c) => caixa.has(c.id) && !c.saldoInicial.data && c.saldo !== 0).map((c) => c.id),
    vencidasAntes: { pagar: antes("saida"), receber: antes("entrada") },
  };
}

export const DIAS_FOLEGO = 60;

/** Próximos dias do caixa com tudo o que está em aberto, inclusive o vencido, em três cenários de atraso dos clientes. */
export async function carregarFolego(supabase: Cliente, recorte: Recorte, modoCartao: ModoCartao | PromiseLike<ModoCartao>, hoje: string): Promise<Folego[]> {
  const [contas, ts, modo] = await Promise.all([
    saldosDasContas(supabase, undefined, { arquivadas: true }),
    lerTransacoes(supabase, (q) => q.or(`status.in.${abertos},and(status.eq.pago,data.gt.${hoje},data.lte.${somarDias(hoje, DIAS_FOLEGO)})`)),
    modoCartao,
  ]);
  const daConta = contasDoFiltro(contas, recorte);
  const caixa = contasDeCaixa(contas, recorte);
  const saldo = contas.filter((c) => caixa.has(c.id)).reduce((s, c) => s + c.saldo, 0);
  const linhas = ts
    .filter((t) => passaNoFiltro(t, recorte, daConta))
    .map((t) => classificar(t, modo, hoje))
    .filter((l): l is LinhaGerencial => !!l);
  return [0, 15, 30].map((atraso) => folegoDoCaixa(linhas, caixa, saldo, hoje, DIAS_FOLEGO, atraso));
}

/** Filtros do endereço da página: período, titular, conta, categoria, centro de custo e empreendimento. */
export function lerFiltroGerencial(sp: Record<string, unknown>, hoje: string) {
  const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
  const mes = mesSelecionado(sp.mes, hoje);
  const periodo: Periodo = PERIODOS.find((p) => p.valor === sp.periodo)?.valor ?? "mes";
  const [de, ate] = [texto(sp.de), texto(sp.ate)];
  const valido = dataReal(de) && dataReal(ate) && de <= ate && ate <= somarDias(de, 366 * 5);
  const { inicio, fim, meses } = intervaloDoPeriodo(periodo, mes, valido ? de : undefined, valido ? ate : undefined);
  const recorte = lerRecorte(sp, CAMPOS_GERENCIAIS);
  const filtro: FiltroGerencial = { ...recorte, inicio, fim };
  // O que precisa continuar no endereço ao trocar de período, de aba ou ao baixar a planilha.
  const params = new URLSearchParams(paramsDoRecorte(recorte));
  if (ehMes(sp.mes)) params.set("mes", sp.mes);
  if (periodo !== "mes") params.set("periodo", periodo);
  if (periodo === "personalizado" && valido) {
    params.set("de", de);
    params.set("ate", ate);
  }
  const rotulo =
    periodo === "mes"
      ? rotuloMes(mes)
      : periodo === "personalizado"
        ? `${formatarData(inicio)} a ${formatarData(fim)}`
        : `${rotuloMes(meses[0])} a ${rotuloMes(meses[meses.length - 1])}`;
  return { filtro, recorte, periodo, params, rotulo };
}

export type DadosGerenciais = Awaited<ReturnType<typeof carregarGerencial>>;
