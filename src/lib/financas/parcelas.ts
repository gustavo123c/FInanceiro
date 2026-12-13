// Compra parcelada: uma parcela por mês, no mesmo dia (ou no último dia, em meses mais curtos).
import { dividirIgual } from "./racha";
import { deslocarMes, diasNoMes } from "./periodo";

export interface Parcela {
  numero: number;
  valorCentavos: number;
  data: string;
}

export const MAX_PARCELAS = 48;

/** Data da parcela `i` (0 = a primeira, na própria data da compra). 31/01 + 1 mês → 28/02 (ou 29). */
export function dataDaParcela(dataInicial: string, i: number): string {
  const mes = deslocarMes(dataInicial.slice(0, 7), i);
  const dia = Math.min(Number(dataInicial.slice(8, 10)), diasNoMes(mes));
  return `${mes}-${String(dia).padStart(2, "0")}`;
}

/** Divide o total em n parcelas mensais; os centavos que sobram vão nas primeiras. */
export function parcelar(totalCentavos: number, n: number, dataInicial: string): Parcela[] {
  return dividirIgual(totalCentavos, n).map((valorCentavos, i) => ({ numero: i + 1, valorCentavos, data: dataDaParcela(dataInicial, i) }));
}
