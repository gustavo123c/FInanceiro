// A chave da API: "saldo_" + 40 letras e números sorteados (238 bits) + 6 de conferência.
// O banco guarda só o sha256. A conferência permite recusar um erro de cópia sem ir ao banco.
import { createHash, randomInt } from "node:crypto";

const ALFABETO = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const FORMATO = /^saldo_[0-9A-Za-z]{46}$/;

const sha256 = (s: string) => createHash("sha256").update(s).digest();

function conferencia(corpo: string): string {
  let n = sha256(corpo).readUInt32BE(0);
  let r = "";
  for (let i = 0; i < 6; i++) {
    r += ALFABETO[n % 62];
    n = Math.floor(n / 62);
  }
  return r;
}

export function sortearChave(): { chave: string; inicio: string; resumo: string } {
  const corpo = Array.from({ length: 40 }, () => ALFABETO[randomInt(62)]).join("");
  const chave = `saldo_${corpo}${conferencia(corpo)}`;
  return { chave, inicio: chave.slice(0, 10), resumo: sha256(chave).toString("hex") };
}

export function chaveBemEscrita(chave: string): boolean {
  return FORMATO.test(chave) && conferencia(chave.slice(6, 46)) === chave.slice(46);
}

/** O código de envio aceita qualquer texto de quem chama; o banco guarda um uuid sempre igual para o mesmo texto. */
export function codigoDeEnvio(texto: string): string {
  const h = sha256(`envio|${texto}`).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
