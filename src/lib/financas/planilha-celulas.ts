// O que está escrito em cada célula de uma planilha: data, valor, tipo e forma de pagamento. Também separa o CSV em células.
import { dataReal, somarDias } from "./datas";
import { parseValorBR } from "./dinheiro";
import { normalizar } from "./texto";
import type { FormaPagamento, TipoMovimento } from "./tipos";

export type Celula = string | number | boolean | Date | null | undefined;

/** Lê uma data em qualquer formato comum. Devolve aaaa-mm-dd ou null. */
export function lerData(c: Celula, hoje: string): string | null {
  if (c == null || c === "") return null;
  if (c instanceof Date) {
    if (isNaN(c.getTime())) return null;
    return `${c.getUTCFullYear()}-${String(c.getUTCMonth() + 1).padStart(2, "0")}-${String(c.getUTCDate()).padStart(2, "0")}`;
  }
  if (typeof c === "number") {
    // Número de série do Excel (dias desde 30/12/1899), aceito entre 1954 e 2119.
    if (c > 20000 && c < 80000 && Number.isInteger(Math.floor(c))) return somarDias("1899-12-30", Math.floor(c));
    return null;
  }
  const s = String(c).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) ?? s.match(/^(20\d{2})(0[1-9]|1[0-2])([0-3]\d)$/);
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    return dataReal(iso) ? iso : null;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?(?:\s|$)/);
  if (m) {
    const dia = Number(m[1]),
      mes = Number(m[2]);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
    let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(hoje.slice(0, 4));
    let iso = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    if (!m[3] && iso > hoje) {
      ano -= 1;
      iso = `${ano}${iso.slice(4)}`;
    }
    return dataReal(iso) ? iso : null;
  }
  return null;
}

/** Lê um valor em centavos com sinal (negativo = saída). */
export function lerValor(c: Celula): number | null {
  if (c == null || c === "") return null;
  if (typeof c === "number") return Number.isFinite(c) ? Math.round(c * 100) : null;
  if (typeof c !== "string") return null;
  let s = c.trim().replace(/\s/g, "").replace(/^r\$/i, "").replace(/r\$/i, "");
  let negativo = false;
  if (s.startsWith("+")) s = s.slice(1).replace(/^r\$/i, "");
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    negativo = true;
    s = s.slice(1);
  }
  if (s.endsWith("-")) {
    negativo = true;
    s = s.slice(0, -1);
  }
  if (/^[dD]$/.test(s.slice(-1)) && /\d/.test(s.slice(-2, -1))) {
    negativo = true;
    s = s.slice(0, -1);
  }
  if (/^[cC]$/.test(s.slice(-1)) && /\d/.test(s.slice(-2, -1))) s = s.slice(0, -1);
  s = s.replace(/^r\$/i, "");
  // Formato americano "1,234.56"
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  const v = parseValorBR(s);
  if (v === null) return null;
  return negativo ? -v : v;
}

export function lerTipo(c: Celula): TipoMovimento | null {
  const n = normalizar(String(c ?? ""));
  if (!n) return null;
  if (/invest|aplic|aporte|poupanca|guardei/.test(n)) return "investimento";
  if (/transf.*(propria|conta)|entre contas/.test(n)) return "transferencia";
  if (/^e$|entr|receb|receita|credito|ganho|^c$/.test(n)) return "entrada";
  if (/^s$|said|gast|despes|debito|pag|compra|^d$/.test(n)) return "saida";
  return null;
}

/** Linha que é só um título de seção ("Entradas", "Saídas", "Investimentos"). */
export function secao(l: Celula[]): TipoMovimento | null {
  const preenchidas = l.filter((c) => c != null && String(c).trim() !== "");
  if (preenchidas.length !== 1 || typeof preenchidas[0] !== "string") return null;
  const t = normalizar(preenchidas[0]);
  if (/^(entradas?|recebimentos?|receitas?)$/.test(t)) return "entrada";
  if (/^(saidas?|gastos?|despesas?)$/.test(t)) return "saida";
  if (/^(investimentos?|aplicacoes)$/.test(t)) return "investimento";
  return null;
}

export const titulo = (c: Celula) => (c instanceof Date ? "" : String(c ?? "").trim());

/** "Pix", "Cartão de débito", "Débito automático"... O que não se reconhece fica em branco. */
export function lerForma(c: Celula): FormaPagamento | null {
  const palavras = normalizar(titulo(c)).split(" ");
  const tem = (...ps: string[]) => ps.some((p) => palavras.includes(p));
  if (tem("pix")) return "pix";
  if (tem("boleto", "boletos")) return "boleto";
  if (tem("debito")) return "debito";
  if (tem("credito", "cartao")) return "credito";
  if (tem("dinheiro", "especie")) return "dinheiro";
  if (tem("outra", "outro", "outros")) return "outro";
  return null;
}

/** O Excel recebe um apóstrofo antes de textos que pareceriam fórmula; na volta ele sai. */
export const semApostrofo = (t: string) => t.replace(/^'(?=[=+\-@])/, "");

/** Lê CSV com separador ; , ou tab e aspas. */
export function lerCSV(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "");
  // O separador é o que mais se repete igual linha a linha: o começo do arquivo costuma ter só o nome do banco.
  const amostra = t
    .split(/\r?\n/, 40)
    .map((l) => l.replace(/"[^"]*"/g, ""))
    .filter((l) => l.trim());
  const pontos = (sep: string) => {
    const linhasPorQuantidade = new Map<number, number>();
    for (const l of amostra) {
      const n = l.split(sep).length - 1;
      if (n) linhasPorQuantidade.set(n, (linhasPorQuantidade.get(n) ?? 0) + 1);
    }
    return Math.max(0, ...[...linhasPorQuantidade].map(([n, linhas]) => linhas + n / 1000));
  };
  const sep = [";", "\t", ","].sort((a, b) => pontos(b) - pontos(a))[0];
  const linhas: string[][] = [];
  let linha: string[] = [];
  let cel = "";
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') {
        cel += '"';
        i++;
      } else if (ch === '"') aspas = false;
      else cel += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) {
      linha.push(cel);
      cel = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      linha.push(cel);
      linhas.push(linha);
      linha = [];
      cel = "";
    } else cel += ch;
  }
  if (cel !== "" || linha.length) {
    linha.push(cel);
    linhas.push(linha);
  }
  return linhas.map((l) => l.map((c) => c.trim()));
}
