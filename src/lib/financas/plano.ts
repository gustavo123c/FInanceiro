// Plano para sair do vermelho: contas simples sobre os próprios gastos. Não é previsão nem conselho de investimento.
import { contaComoSaida, ehReembolso } from "./calculos";
import { somarDias } from "./datas";
import { normalizar } from "./texto";
import type { RecorrenciaBase } from "./projecao";
import type { ModoCartao, Movimento } from "./tipos";

type Mov = Movimento & { status?: string; vencimento?: string | null };

export interface CategoriaDoPlano {
  categoria: string;
  porMes: number;
}

export interface BaseDoPlano {
  /** Dias de lançamentos usados na média. */
  dias: number;
  rendaPorDia: number;
  /** Contas fixas, moradia, saúde e o que mais não dá para cortar de uma semana para a outra. */
  fixoPorDia: number;
  /** O que dá para cortar, do maior para o menor. */
  cortaveis: CategoriaDoPlano[];
  cortavelPorDia: number;
}

export const DIAS_DO_PLANO = 90;
const MES = 30.44;
const POR_DIA = { semanal: 1 / 7, mensal: 1 / MES, anual: 1 / 365.25 } as const;
const NAO_CORTA = /casa|moradia|aluguel|saude|farmacia|educacao|escola|imposto|taxa|contas|cartao|transferencia|pessoas|trabalho|sem categoria/;

export function baseDoPlano(movs: Mov[], recorrencias: RecorrenciaBase[], hoje: string, modo: ModoCartao): BaseDoPlano | null {
  const desde = somarDias(hoje, -DIAS_DO_PLANO + 1);
  const pagos = movs.filter((m) => (m.status ?? "pago") === "pago" && m.data !== null && m.data >= desde && m.data <= hoje);
  if (!pagos.length) return null;
  const primeiro = pagos.reduce((a, m) => (m.data! < a ? m.data! : a), hoje);
  const dias = Math.round((Date.parse(hoje) - Date.parse(primeiro)) / 86_400_000) + 1;
  // Com menos de uma semana, um gasto só já distorce a média.
  if (dias < 7) return null;

  const fixas = recorrencias.filter((r) => r.ativa && r.tipo === "saida");
  const nomes = new Set(fixas.map((r) => normalizar(r.descricao)));
  let renda = 0;
  let essencial = 0;
  const porCategoria = new Map<string, number>();
  for (const m of pagos) {
    if (m.tipo === "entrada") {
      if (ehReembolso(m)) essencial -= m.valorCentavos;
      else renda += m.valorCentavos;
    }
    if (!contaComoSaida(m, modo) || nomes.has(normalizar(m.descricao))) continue;
    const categoria = m.categoria ?? "Sem categoria";
    if (m.vencimento || m.ehPagamentoFatura || NAO_CORTA.test(normalizar(categoria))) essencial += m.valorCentavos;
    else porCategoria.set(categoria, (porCategoria.get(categoria) ?? 0) + m.valorCentavos);
  }
  const cortaveis = [...porCategoria]
    .map(([categoria, total]) => ({ categoria, porMes: Math.round((total / dias) * MES) }))
    .sort((a, b) => b.porMes - a.porMes || a.categoria.localeCompare(b.categoria, "pt-BR"));
  return {
    dias,
    rendaPorDia: renda / dias,
    fixoPorDia: Math.max(0, essencial) / dias + fixas.reduce((s, r) => s + r.valorCentavos * POR_DIA[r.frequencia], 0),
    cortaveis,
    cortavelPorDia: [...porCategoria.values()].reduce((s, v) => s + v, 0) / dias,
  };
}

export interface Simulacao {
  /** Quanto dá para gastar por semana no que é cortável. */
  porSemana: number;
  economiaPorMes: number;
  /** Quanto sobra (ou falta) por mês com este corte. */
  sobraPorMes: number;
  /** Dia em que o saldo volta a ficar positivo; null: neste ritmo não volta. */
  volta: string | null;
}

/** `corte` vai de 0 a 1 e vale igual para tudo o que é cortável. */
export function simularCorte(b: BaseDoPlano, saldo: number, corte: number, hoje: string): Simulacao {
  const gasto = b.cortavelPorDia * (1 - corte);
  const sobra = b.rendaPorDia - b.fixoPorDia - gasto;
  const dias = saldo >= 0 ? 0 : sobra > 0 ? Math.floor(-saldo / sobra) + 1 : Infinity;
  return {
    porSemana: Math.floor(gasto * 7),
    economiaPorMes: Math.round(b.cortavelPorDia * corte * MES),
    sobraPorMes: Math.round(sobra * MES),
    // Além de dois anos a conta não diz mais nada.
    volta: dias <= 730 ? somarDias(hoje, dias) : null,
  };
}

/** O menor corte (de 5 em 5%) que volta ao azul em até `dias`; null quando só cortar não basta. */
export function corteQueBasta(b: BaseDoPlano, saldo: number, hoje: string, dias = 60): number | null {
  const limite = somarDias(hoje, dias);
  for (let c = 0; c <= 50; c += 5) {
    const { volta } = simularCorte(b, saldo, c / 100, hoje);
    if (volta && volta <= limite) return c;
  }
  return null;
}
