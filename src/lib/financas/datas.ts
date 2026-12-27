// Datas como string ISO "aaaa-mm-dd" (sem fuso), exibidas como "dd/mm/aaaa".

export const FUSO = "America/Sao_Paulo";

export function hojeISO(agora: Date = new Date()): string {
  // en-CA formata como aaaa-mm-dd
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(agora);
}

/** O dia existe no calendário? "2026-02-31" tem o formato certo e não existe. */
export function dataReal(iso: string | null | undefined): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "1990") return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso);
}

export function formatarData(iso: string | null | undefined): string {
  if (!iso) return "sem data";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "23 dez"; de outro ano, "23 dez 2025". Para listas, onde a data inteira repetida só pesa. */
export function dataCurta(iso: string | null | undefined, hoje: string = hojeISO()): string {
  if (!iso) return "sem data";
  const [a, m, d] = iso.split("-");
  return `${Number(d)} ${MESES_CURTOS[Number(m) - 1]}${a === hoje.slice(0, 4) ? "" : ` ${a}`}`;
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

export function inicioDoMes(iso: string): string {
  return iso.slice(0, 8) + "01";
}

export function fimDoMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return deUTC(new Date(Date.UTC(a, m, 0)));
}

/** Última ocorrência do dia da semana até hoje (inclusive). */
export function ultimoDiaDaSemana(hoje: string, alvo: number): string {
  const diff = (diaDaSemana(hoje) - alvo + 7) % 7;
  return somarDias(hoje, -diff);
}

/** O prazo contado a partir de hoje: "hoje", "amanhã", "em 3 dias", "ontem", "há 4 dias". */
export function prazo(iso: string, hoje: string): string {
  const n = Math.round((Date.parse(iso) - Date.parse(hoje)) / 86_400_000);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}
