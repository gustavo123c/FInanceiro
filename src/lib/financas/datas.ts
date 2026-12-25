// Datas como string ISO "aaaa-mm-dd" (sem fuso), exibidas como "dd/mm/aaaa".

export const FUSO = "America/Sao_Paulo";

export function hojeISO(agora: Date = new Date()): string {
  // en-CA formata como aaaa-mm-dd
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(agora);
}

export function formatarData(iso: string | null | undefined): string {
  if (!iso) return "sem data";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function paraUTC(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

function deUTC(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function somarDias(iso: string, dias: number): string {
  const dt = paraUTC(iso);
  dt.setUTCDate(dt.getUTCDate() + dias);
  return deUTC(dt);
}

/** 0 = domingo … 6 = sábado */
export function diaDaSemana(iso: string): number {
  return paraUTC(iso).getUTCDay();
}

/** Semana começa no domingo. */
export function inicioDaSemana(iso: string): string {
  return somarDias(iso, -diaDaSemana(iso));
}

export function inicioDoMes(iso: string): string {
  return iso.slice(0, 8) + "01";
}

export function fimDoMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return deUTC(new Date(Date.UTC(a, m, 0)));
}

export function mesAnterior(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return deUTC(new Date(Date.UTC(a, m - 2, 1)));
}

/** Última ocorrência do dia da semana até hoje (inclusive). */
export function ultimoDiaDaSemana(hoje: string, alvo: number): string {
  const diff = (diaDaSemana(hoje) - alvo + 7) % 7;
  return somarDias(hoje, -diff);
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function nomeDoMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "Hoje", "Ontem" ou "sábado, 05/12" */
export function rotuloDia(iso: string | null, hoje: string): string {
  if (!iso) return "Sem data";
  if (iso === hoje) return "Hoje";
  if (iso === somarDias(hoje, -1)) return "Ontem";
  const [, m, d] = iso.split("-");
  return `${DIAS[diaDaSemana(iso)]}, ${d}/${m}`;
}

/** O prazo contado a partir de hoje: "hoje", "amanhã", "em 3 dias", "ontem", "há 4 dias". */
export function prazo(iso: string, hoje: string): string {
  const n = Math.round((Date.parse(iso) - Date.parse(hoje)) / 86_400_000);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}
