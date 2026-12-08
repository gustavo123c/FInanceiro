// Extratos OFX (padrão dos bancos brasileiros): vira uma planilha simples
// [Data, Descrição, Valor] para passar pelo mesmo fluxo de revisão da planilha.
import type { Celula } from "./planilha";

function tag(bloco: string, nome: string): string | null {
  const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"));
  return m ? m[1].trim() : null;
}

export function ehOFX(texto: string): boolean {
  return /<OFX>/i.test(texto) || /OFXHEADER:/i.test(texto);
}

export function lerOFX(texto: string): Celula[][] {
  const linhas: Celula[][] = [["Data", "Descrição", "Valor"]];
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  for (const b of blocos) {
    const corpo = b.split(/<\/STMTTRN>/i)[0];
    const dt = tag(corpo, "DTPOSTED");
    const valor = tag(corpo, "TRNAMT");
    const desc = tag(corpo, "MEMO") || tag(corpo, "NAME") || "Lançamento";
    if (!dt || !valor) continue;
    const data = `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`;
    // TRNAMT usa ponto decimal ("-20.93"); alguns bancos mandam vírgula
    const v = Number(valor.replace(",", "."));
    if (!Number.isFinite(v)) continue;
    linhas.push([data, desc, v]);
  }
  return linhas;
}
