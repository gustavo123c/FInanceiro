// Pix "copia e cola" estático (BR Code / EMV), gerado no próprio app — sem serviço externo.
// Padrão do Banco Central: campos ID (2 dígitos) + tamanho (2 dígitos) + valor, e CRC16 no fim.

import { limparDocumento, problemaDoDocumento } from "./documento";

export interface DadosPix {
  chave: string;
  nome: string; // quem recebe
  cidade: string;
  valorCentavos?: number | null;
  descricao?: string | null;
}

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, "0")}${valor}`;

/** Remove acentos e caracteres fora do padrão (o BR Code aceita só ASCII básico). */
function ascii(texto: string, max: number) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .,\-/@+*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), em 4 dígitos hexadecimais maiúsculos. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type TipoChave = "cpf" | "cnpj" | "telefone" | "email" | "aleatoria";

/** Normaliza a chave como o Pix espera: CPF/CNPJ só números, telefone com +55, e-mail minúsculo. */
export function normalizarChave(chave: string): { chave: string; tipo: TipoChave } | null {
  const c = chave.trim();
  if (!c) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return { chave: c.toLowerCase(), tipo: "aleatoria" };
  if (c.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? { chave: c.toLowerCase(), tipo: "email" } : null;
  const digitos = c.replace(/\D/g, "");
  if (c.startsWith("+")) return digitos.length >= 12 && digitos.length <= 13 ? { chave: `+${digitos}`, tipo: "telefone" } : null;
  if (/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(c) && !problemaDoDocumento(digitos, "pf")) return { chave: digitos, tipo: "cpf" };
  // O CNPJ pode ter letras desde julho de 2026.
  const documento = limparDocumento(c);
  if (documento.length === 14 && /^[\dA-Z./-]+$/i.test(c) && !problemaDoDocumento(documento, "pj")) return { chave: documento, tipo: "cnpj" };
  if (/^[\d\s()+-]+$/.test(c) && (digitos.length === 10 || digitos.length === 11)) return { chave: `+55${digitos}`, tipo: "telefone" };
  if (/^[\d\s()+-]+$/.test(c) && (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55"))
    return { chave: `+${digitos}`, tipo: "telefone" };
  return null;
}

/** Monta o "Pix copia e cola". A chave já deve vir normalizada (ver `normalizarChave`). */
export function payloadPix({ chave, nome, cidade, valorCentavos, descricao }: DadosPix): string {
  const quem = campo("00", "br.gov.bcb.pix") + campo("01", chave);
  // O tamanho de um campo tem 2 dígitos: chave e descrição juntas não passam de 99, senão o banco recusa o código.
  const desc = descricao ? ascii(descricao, Math.max(0, Math.min(40, 99 - quem.length - 4))) : "";
  const conta = quem + (desc ? campo("02", desc) : "");
  const corpo =
    campo("00", "01") +
    campo("26", conta) +
    campo("52", "0000") +
    campo("53", "986") +
    (valorCentavos && valorCentavos > 0 ? campo("54", (valorCentavos / 100).toFixed(2)) : "") +
    campo("58", "BR") +
    campo("59", ascii(nome, 25) || "Recebedor") +
    campo("60", ascii(cidade, 15) || "Brasil") +
    campo("62", campo("05", "***")) +
    "6304";
  return corpo + crc16(corpo);
}
