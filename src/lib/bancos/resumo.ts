/** O que dizer quando chegam transações: quantas já viraram lançamento e quantas esperam a pessoa. */
export function resumoDoBanco(importadas: number, lancadas: number): string {
  const espera = importadas - lancadas;
  if (!lancadas) return importadas === 1 ? "Chegou 1 transação nova do banco" : `Chegaram ${importadas} transações novas do banco`;
  const feitas = lancadas === 1 ? "1 gasto do banco virou lançamento" : `${lancadas} gastos do banco viraram lançamento`;
  return espera ? `${feitas}. ${espera} para conferir` : feitas;
}
