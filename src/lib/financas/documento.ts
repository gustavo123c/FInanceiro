// CPF e CNPJ (inclusive o CNPJ com letras, em vigor desde julho de 2026). Guardamos só os caracteres, sem pontuação.

export type TipoTitular = "pf" | "pj";

export const limparDocumento = (texto: string) => texto.toUpperCase().replace(/[^0-9A-Z]/g, "");

const repetido = (d: string) => /^(.)\1+$/.test(d);

function cpfValido(d: string): boolean {
  if (!/^\d{11}$/.test(d) || repetido(d)) return false;
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    return ((soma * 10) % 11) % 10;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

function cnpjValido(d: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || repetido(d)) return false;
  const digito = (n: number) => {
    let soma = 0;
    // Pesos de 2 a 9, da direita para a esquerda. O valor da letra é o código ASCII menos 48.
    for (let i = 0; i < n; i++) soma += (d.charCodeAt(i) - 48) * (((n - 1 - i) % 8) + 2);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

/** Mensagem para a pessoa se o documento não serve; null quando está certo (ou vazio: é opcional). */
export function problemaDoDocumento(texto: string, tipo?: TipoTitular): string | null {
  const d = limparDocumento(texto);
  if (!d) return null;
  if (tipo === "pf") return cpfValido(d) ? null : "Esse CPF não é válido. Confira os números.";
  if (tipo === "pj") return cnpjValido(d) ? null : "Esse CNPJ não é válido. Confira os números.";
  return cpfValido(d) || cnpjValido(d) ? null : "Esse CPF ou CNPJ não é válido. Confira os números.";
}

/** "12345678000195" → "12.345.678/0001-95" */
export function formatarDocumento(d: string | null | undefined): string {
  if (!d) return "";
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  return d;
}

/** Para listas e histórico: só o bastante para reconhecer. "•••.456.789-••" */
export function documentoOculto(d: string | null | undefined): string {
  if (!d) return "";
  if (d.length === 11) return `•••.${d.slice(3, 6)}.${d.slice(6, 9)}-••`;
  if (d.length === 14) return `••.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-••`;
  return "•••";
}
