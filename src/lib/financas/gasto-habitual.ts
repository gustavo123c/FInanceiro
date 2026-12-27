// Quanto costuma sair por dia, fora das contas com dia certo.
import { contaComoSaida } from "./calculos";
import { somarDias } from "./datas";
import { normalizar } from "./texto";
import type { ModoCartao, Movimento } from "./tipos";

interface Gasto {
  descricao: string;
  valorCentavos: number;
  vencimento?: string | null;
  status?: string;
}

/**
 * Média dos gastos pagos no período, sem o que tem vencimento nem o que é conta fixa (esses já entram na previsão no dia
 * certo). `dias` é o tamanho do período; com menos de 7 não dá para dizer.
 */
export function gastoDoDiaADia(gastos: Gasto[], recorrencias: { descricao: string }[], dias: number): number {
  if (dias < 7) return 0;
  const fixas = new Set(recorrencias.map((r) => normalizar(r.descricao)));
  const total = gastos.filter((g) => !g.vencimento && !fixas.has(normalizar(g.descricao))).reduce((s, g) => s + g.valorCentavos, 0);
  return Math.round(total / dias);
}

/** A mesma média, tirada dos últimos 90 dias (ou desde o primeiro gasto, se for mais recente). */
export function gastoHabitual(movs: (Movimento & Gasto)[], recorrencias: { descricao: string }[], hoje: string, modo: ModoCartao): number {
  const desde = somarDias(hoje, -90);
  const gastos = movs.filter((t) => (t.status ?? "pago") === "pago" && contaComoSaida(t, modo) && t.data !== null && t.data <= hoje && t.data > desde);
  const primeiro = gastos.reduce((m, t) => (t.data! < m ? t.data! : m), hoje);
  const dias = Math.round((Date.parse(hoje) - Date.parse(primeiro)) / 86_400_000) + 1;
  return gastoDoDiaADia(gastos, recorrencias, dias);
}
