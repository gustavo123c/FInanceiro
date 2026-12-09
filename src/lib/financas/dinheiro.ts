// Valores sempre em centavos (inteiro). Nunca usar float para dinheiro.

/** Formata centavos no padrão brasileiro: 120400 → "R$ 1.204,00". */
export function formatarBRL(centavos: number, opcoes: { sinal?: boolean } = {}): string {
  if (!Number.isInteger(centavos)) throw new Error("valor em centavos deve ser inteiro");
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100);
  const cent = abs % 100;
  const reaisTxt = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const corpo = `R$ ${reaisTxt},${cent.toString().padStart(2, "0")}`;
  if (negativo) return `− ${corpo}`;
  if (opcoes.sinal && centavos > 0) return `+ ${corpo}`;
  return corpo;
}

/**
 * Converte texto de valor em centavos.
 * Aceita "20,93", "R$ 1.204,00", "80", "1204.5", "1.204". Retorna null se não for valor.
 */
export function parseValorBR(texto: string): number | null {
  let t = texto
    .trim()
    .replace(/^r\$\s*/i, "")
    .replace(/\s/g, "");
  if (!t || !/^\d[\d.,]*$/.test(t)) return null;

  const temVirgula = t.includes(",");
  if (temVirgula) {
    // Vírgula é decimal; pontos são milhar.
    const [inteiro, dec = "", ...resto] = t.split(",");
    if (resto.length) return null;
    if (dec.length > 2) return null;
    if (inteiro.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(inteiro)) return null;
    t = inteiro.replace(/\./g, "") + "." + dec.padEnd(2, "0");
  } else if (t.includes(".")) {
    // Só pontos: "1.204" (milhar) ou "20.93" (decimal no estilo americano).
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    else if (!/^\d+\.\d{1,2}$/.test(t)) return null;
  }
  const [i, d = "0"] = t.split(".");
  const centavos = Number(i) * 100 + Number(d.padEnd(2, "0"));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

/** Variação percentual inteira (arredondada) entre dois valores; null se não há base. */
export function variacaoPercentual(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
}
