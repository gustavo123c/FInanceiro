// Mês selecionado (aaaa-mm), períodos de análise e rótulos de data em pt-BR.
import { diaDaSemana, fimDoMes, somarDias } from "./datas";

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan.", "fev.", "mar.", "abr.", "maio", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export const ehMes = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Mês da URL (?mes=2026-12) ou o mês de hoje. */
export function mesSelecionado(valor: unknown, hoje: string): string {
  return ehMes(valor) ? valor : hoje.slice(0, 7);
}

export function deslocarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export function limitesDoMes(mes: string): { inicio: string; fim: string } {
  const inicio = `${mes}-01`;
  return { inicio, fim: fimDoMes(inicio) };
}

export function diasNoMes(mes: string): number {
  return Number(limitesDoMes(mes).fim.slice(8));
}

/** "dezembro" */
export function nomeMes(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1];
}

/** "Dezembro 2026" (só a primeira letra maiúscula) */
export function rotuloMes(mes: string): string {
  const n = nomeMes(mes);
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${mes.slice(0, 4)}`;
}

/** "dez." */
export function mesCurto(mes: string): string {
  return MESES_CURTOS[Number(mes.slice(5, 7)) - 1];
}

/** "Hoje", "Ontem", "Domingo, 6 de dez." */
export function rotuloDiaLongo(iso: string | null, hoje: string): string {
  if (!iso) return "Na espera";
  if (iso === hoje) return "Hoje";
  if (iso === somarDias(hoje, -1)) return "Ontem";
  const d = Number(iso.slice(8));
  const mesTxt = MESES_CURTOS[Number(iso.slice(5, 7)) - 1];
  const ano = iso.slice(0, 4) !== hoje.slice(0, 4) ? ` de ${iso.slice(0, 4)}` : "";
  return `${DIAS[diaDaSemana(iso)]}, ${d} de ${mesTxt}${ano}`;
}

export type Periodo = "mes" | "3m" | "6m" | "ano" | "personalizado";

export const PERIODOS: { valor: Periodo; rotulo: string }[] = [
  { valor: "mes", rotulo: "Este mês" },
  { valor: "3m", rotulo: "3 meses" },
  { valor: "6m", rotulo: "6 meses" },
  { valor: "ano", rotulo: "Ano" },
  { valor: "personalizado", rotulo: "Personalizado" },
];

export interface Intervalo {
  inicio: string;
  fim: string;
  meses: string[]; // aaaa-mm em ordem
}

function mesesEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  let m = inicio.slice(0, 7);
  const ultimo = fim.slice(0, 7);
  while (m <= ultimo && out.length < 120) {
    out.push(m);
    m = deslocarMes(m, 1);
  }
  return out;
}

/** Intervalo de um período terminando no mês selecionado. */
export function intervaloDoPeriodo(periodo: Periodo, mes: string, de?: string, ate?: string): Intervalo {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (periodo === "personalizado" && ok(de) && ok(ate) && de! <= ate!) {
    return { inicio: de!, fim: ate!, meses: mesesEntre(de!, ate!) };
  }
  const n = periodo === "3m" ? 3 : periodo === "6m" ? 6 : periodo === "ano" ? 12 : 1;
  const primeiro = periodo === "ano" ? `${mes.slice(0, 4)}-01` : deslocarMes(mes, -(n - 1));
  const ultimo = periodo === "ano" ? `${mes.slice(0, 4)}-12` : mes;
  const inicio = `${primeiro}-01`;
  const fim = limitesDoMes(ultimo).fim;
  return { inicio, fim, meses: mesesEntre(inicio, fim) };
}

/** O dia `hoje` transportado para o mês `mes`: 31 vira o último dia dos meses mais curtos. */
export function mesmoDiaEm(mes: string, hoje: string): string {
  return `${mes}-${String(Math.min(Number(hoje.slice(8)), diasNoMes(mes))).padStart(2, "0")}`;
}

/**
 * Período anterior de mesmo tamanho (para comparação). Com `hoje`, um período ainda em andamento é comparado só até o mesmo
 * ponto do anterior: 5 dias de dezembro contra 5 de novembro, e não contra o mês inteiro. `ate` diz onde parou.
 */
export function intervaloAnterior(i: Intervalo, hoje?: string): Intervalo & { ate: string | null } {
  const emAndamento = hoje !== undefined && i.inicio <= hoje && hoje < i.fim;
  if (i.meses.length && i.inicio.endsWith("-01") && i.fim === limitesDoMes(i.meses[i.meses.length - 1]).fim) {
    const n = i.meses.length;
    const primeiro = deslocarMes(i.meses[0], -n);
    const ultimo = deslocarMes(i.meses[0], -1);
    const ate = emAndamento ? mesmoDiaEm(ultimo, hoje) : null;
    return { inicio: `${primeiro}-01`, fim: ate ?? limitesDoMes(ultimo).fim, meses: mesesEntre(`${primeiro}-01`, `${ultimo}-01`), ate };
  }
  const dias = Math.round((Date.parse(i.fim) - Date.parse(i.inicio)) / 86400000) + 1;
  const fim = somarDias(i.inicio, -1);
  const inicio = somarDias(fim, -(dias - 1));
  const ate = emAndamento ? somarDias(inicio, Math.round((Date.parse(hoje) - Date.parse(i.inicio)) / 86400000)) : null;
  return { inicio, fim: ate ?? fim, meses: mesesEntre(inicio, ate ?? fim), ate };
}
