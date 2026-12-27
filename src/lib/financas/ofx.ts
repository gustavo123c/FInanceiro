// Extratos OFX (padrão dos bancos brasileiros). Serve a dois fluxos:
// - lerOFX: vira uma planilha simples [Data, Descrição, Valor] para a revisão da importação;
// - lerExtratos: itens com sinal, período e saldo do banco, para a conciliação.
import { ehLinhaDeSaldo } from "./rodape";
import { normalizarTransacao, type ErroLinha, type ExtratoLido, type TransacaoExtrato } from "./extrato";
import type { Celula } from "./planilha-celulas";

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function tag(bloco: string, nome: string): string | null {
  const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"));
  if (!m) return null;
  return m[1]
    .replace(/&(#x?[\da-f]+|\w+);/gi, (tudo, e: string) => {
      if (e[0] !== "#") return ENTIDADES[e.toLowerCase()] ?? tudo;
      const codigo = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : tudo;
    })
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

/** "-24.50", "-24,50", "1.234,56" e "1,234.56" → centavos com sinal. */
function centavos(texto: string | null): number | null {
  if (!texto) return null;
  const t = texto.replace(/\s/g, "");
  if (!/^[+-]?[\d.,]+$/.test(t)) return null;
  const decimal = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  const limpo = decimal < 0 ? t : `${t.slice(0, decimal).replace(/[.,]/g, "")}.${t.slice(decimal + 1)}`;
  const n = Math.round(Number(limpo) * 100);
  return Number.isSafeInteger(n) ? n : null;
}

/** linhaInicial: em que linha do arquivo este pedaço começa, para o erro apontar o lugar certo. */
function lerItens(texto: string, linhaInicial = 1): { itens: TransacaoExtrato[]; erros: ErroLinha[] } {
  const itens: TransacaoExtrato[] = [];
  const erros: ErroLinha[] = [];
  let linha = linhaInicial;
  texto.split(/<STMTTRN>/i).forEach((b, k) => {
    const aqui = linha;
    linha += b.split("\n").length - 1;
    if (k === 0) return;
    const corpo = b.split(/<\/STMTTRN>|<\/BANKTRANLIST>|<LEDGERBAL>/i)[0];
    const descricao = tag(corpo, "MEMO") || tag(corpo, "NAME");
    if (descricao && ehLinhaDeSaldo(descricao)) return;
    const t = normalizarTransacao({ data: data(tag(corpo, "DTPOSTED")), valorCentavos: centavos(tag(corpo, "TRNAMT")), descricao });
    if (typeof t === "string") erros.push({ linha: aqui, motivo: `${t} (${k}º lançamento)` });
    else itens.push(t);
  });
  return { itens, erros };
}

export function ehOFX(texto: string): boolean {
  return /<OFX>/i.test(texto) || /OFXHEADER:/i.test(texto);
}

export function lerOFX(texto: string): Celula[][] {
  return [["Data", "Descrição", "Valor"], ...lerItens(texto).itens.map((i): Celula[] => [i.data, i.descricao, i.valorCentavos / 100])];
}

/** Um extrato por conta do arquivo (quase sempre um só). Contas sem período e sem lançamentos ficam de fora. */
export function lerExtratos(texto: string): ExtratoLido[] {
  const partes = texto.split(/<(?:CC)?STMTRS>/i);
  let linha = 1;
  const comLinha = partes.map((p) => {
    const inicial = linha;
    linha += p.split("\n").length - 1;
    return { p, inicial };
  });
  return (partes.length > 1 ? comLinha.slice(1) : comLinha).flatMap(({ p, inicial }) => {
    const { itens, erros } = lerItens(p, inicial);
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
        erros,
      },
    ];
  });
}
