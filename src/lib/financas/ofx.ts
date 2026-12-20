// Extratos OFX (padrão dos bancos brasileiros). Serve a dois fluxos:
// - lerOFX: vira uma planilha simples [Data, Descrição, Valor] para a revisão da importação;
// - lerExtratos: itens com sinal, período e saldo do banco, para a conciliação.
import type { Celula } from "./planilha";
import { normalizar } from "./texto";

export interface ItemOFX {
  data: string;
  /** positivo entrou na conta, negativo saiu */
  valorCentavos: number;
  descricao: string;
}

export interface ExtratoOFX {
  itens: ItemOFX[];
  inicio: string;
  fim: string;
  /** Saldo que o banco informou no arquivo, se informou */
  saldo: { centavos: number; data: string } | null;
  /** "Banco 341 · final 1234" */
  contaBanco: string | null;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function tag(bloco: string, nome: string): string | null {
  const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"));
  if (!m) return null;
  return m[1]
    .replace(/&(#\d+|\w+);/g, (tudo, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : (ENTIDADES[e.toLowerCase()] ?? tudo)))
    .trim();
}

/** "20261204120000[-3:BRT]" → "2026-12-04"; null se não for uma data de verdade. */
function data(texto: string | null): string | null {
  const m = texto?.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) && m[1] > "1990" ? iso : null;
}

/** "-20.93", "-20,93", "1.234,56" e "1,234.56" → centavos com sinal. */
function centavos(texto: string | null): number | null {
  if (!texto) return null;
  const t = texto.replace(/\s/g, "");
  if (!/^[+-]?[\d.,]+$/.test(t)) return null;
  const decimal = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  const limpo = decimal < 0 ? t : `${t.slice(0, decimal).replace(/[.,]/g, "")}.${t.slice(decimal + 1)}`;
  const n = Math.round(Number(limpo) * 100);
  return Number.isSafeInteger(n) ? n : null;
}

/** Alguns bancos põem o saldo no meio dos lançamentos ("Saldo anterior", "S A L D O"): não é dinheiro que andou. */
function ehLinhaDeSaldo(descricao: string): boolean {
  return /^(saldo( (do )?(anterior|dia|atual|final|inicial|total|disponivel|em conta).*)?|s a l d o.*)$/.test(normalizar(descricao));
}

function lerItens(texto: string): ItemOFX[] {
  return texto
    .split(/<STMTTRN>/i)
    .slice(1)
    .flatMap((b) => {
      const corpo = b.split(/<\/STMTTRN>|<\/BANKTRANLIST>|<LEDGERBAL>/i)[0];
      const dia = data(tag(corpo, "DTPOSTED"));
      const valorCentavos = centavos(tag(corpo, "TRNAMT"));
      const descricao = (tag(corpo, "MEMO") || tag(corpo, "NAME") || "Lançamento").replace(/\s+/g, " ").slice(0, 120);
      return dia && valorCentavos && !ehLinhaDeSaldo(descricao) ? [{ data: dia, valorCentavos, descricao }] : [];
    });
}

export function ehOFX(texto: string): boolean {
  return /<OFX>/i.test(texto) || /OFXHEADER:/i.test(texto);
}

export function lerOFX(texto: string): Celula[][] {
  return [["Data", "Descrição", "Valor"], ...lerItens(texto).map((i): Celula[] => [i.data, i.descricao, i.valorCentavos / 100])];
}

/** Um extrato por conta do arquivo (quase sempre um só). Contas sem período e sem lançamentos ficam de fora. */
export function lerExtratos(texto: string): ExtratoOFX[] {
  const partes = texto.split(/<(?:CC)?STMTRS>/i);
  return (partes.length > 1 ? partes.slice(1) : partes).flatMap((p) => {
    const itens = lerItens(p);
    const dias = itens.map((i) => i.data).sort();
    const de = data(tag(p, "DTSTART"));
    const ate = data(tag(p, "DTEND"));
    // O período informado só vale se cobrir todos os lançamentos (há bancos que mandam datas erradas).
    const inicio = de && (!dias.length || de <= dias[0]) ? de : dias[0];
    const fim = ate && (!dias.length || ate >= dias[dias.length - 1]) ? ate : dias[dias.length - 1];
    if (!inicio || !fim || inicio > fim) return [];
    const bloco = p.split(/<LEDGERBAL>/i)[1]?.split(/<\/LEDGERBAL>|<AVAILBAL>/i)[0] ?? "";
    const valor = centavos(tag(bloco, "BALAMT"));
    const numero = tag(p, "ACCTID")?.replace(/\W/g, "");
    const banco = tag(p, "BANKID");
    return [
      {
        itens,
        inicio,
        fim,
        saldo: valor === null ? null : { centavos: valor, data: data(tag(bloco, "DTASOF")) ?? fim },
        contaBanco: numero ? `${banco ? `Banco ${banco.slice(0, 10)} · ` : ""}final ${numero.slice(-4)}` : null,
      },
    ];
  });
}
