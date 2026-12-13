// Rachar uma conta: quanto cada um paga, sem sumir nem sobrar centavo.

/** Divide em `n` partes iguais; os centavos que sobram vão para as primeiras partes. */
export function dividirIgual(totalCentavos: number, n: number): number[] {
  if (n <= 0 || totalCentavos <= 0) return [];
  const base = Math.floor(totalCentavos / n);
  const resto = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}

export interface Parte {
  pessoa: string;
  valorCentavos: number;
}

/**
 * Partes de quem te deve. Quando você também entra na divisão, a sua parte é a primeira
 * (fica com o centavo que sobrar) e não vira cobrança.
 */
export function partesDoRacha(totalCentavos: number, pessoas: string[], incluirVoce: boolean): Parte[] {
  const nomes = pessoas.map((p) => p.trim()).filter(Boolean);
  const valores = dividirIgual(totalCentavos, nomes.length + (incluirVoce ? 1 : 0));
  const deles = incluirVoce ? valores.slice(1) : valores;
  return nomes.map((pessoa, i) => ({ pessoa, valorCentavos: deles[i] }));
}
