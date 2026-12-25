// Exportação no navegador: CSV (Excel em pt-BR abre direto) e XLSX.
import type { TransacaoVista } from "@/lib/tipos-app";
import { FORMAS_PAGAMENTO } from "./financas/tipos";

const TIPO: Record<string, string> = { entrada: "Entrada", saida: "Gasto", investimento: "Investimento", transferencia: "Transferência" };
const COLUNAS = [
  "Data",
  "Hora",
  "Descrição",
  "Tipo",
  "Categoria",
  "Pessoa",
  "Conta",
  "Empreendimento",
  "Centro de custo",
  "Forma de pagamento",
  "Valor",
  "Nota",
];

/**
 * Neutraliza fórmulas em textos vindos do usuário ou de extratos importados
 * ("=HYPERLINK(...)", "+cmd", "@SUM"...): o Excel executaria a fórmula ao abrir o arquivo.
 */
export function textoSeguro(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

function linha(t: TransacaoVista) {
  const valor = (t.tipo === "entrada" ? 1 : -1) * t.valorCentavos;
  return {
    data: t.data ? t.data.split("-").reverse().join("/") : "",
    hora: t.hora ?? "",
    descricao: textoSeguro(t.descricao),
    tipo: TIPO[t.tipo],
    categoria: textoSeguro(t.categoria ?? ""),
    pessoa: textoSeguro(t.pessoa ?? ""),
    conta: textoSeguro(t.contaNome ?? ""),
    empreendimento: textoSeguro(t.empreendimento ?? ""),
    centro: textoSeguro(t.centroCusto ?? ""),
    forma: t.formaPagamento ? FORMAS_PAGAMENTO[t.formaPagamento] : "",
    valor,
    nota: textoSeguro(t.observacao ?? ""),
  };
}

const celula = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function paraCSV(ts: TransacaoVista[]): string {
  const corpo = ts.map((t) => {
    const l = linha(t);
    const valor = (l.valor / 100).toFixed(2).replace(".", ",");
    return [l.data, l.hora, l.descricao, l.tipo, l.categoria, l.pessoa, l.conta, l.empreendimento, l.centro, l.forma, valor, l.nota]
      .map((v) => celula(String(v)))
      .join(";");
  });
  return "﻿" + [COLUNAS.join(";"), ...corpo].join("\r\n");
}

/** CSV de qualquer tabela. Número = centavos inteiros (sai "1234,56"). */
export function tabelaCSV(colunas: string[], linhas: (string | number | null | undefined)[][]): string {
  const valor = (v: string | number | null | undefined) => (typeof v === "number" ? centavosCSV(v) : celula(textoSeguro(v ?? "")));
  return "\uFEFF" + [colunas.map(celula).join(";"), ...linhas.map((l) => l.map(valor).join(";"))].join("\r\n");
}

/** 123456 → "1234,56" sem passar por ponto flutuante. */
export function centavosCSV(c: number): string {
  const abs = Math.abs(c);
  return `${c < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

export async function paraXLSX(ts: TransacaoVista[]): Promise<Blob> {
  const { default: escrever } = await import("write-excel-file/browser");
  const cab = COLUNAS.map((c) => ({ value: c, fontWeight: "bold" as const }));
  const linhas = ts.map((t) => {
    const l = linha(t);
    return [
      { value: t.data ? new Date(`${t.data}T12:00:00`) : null, type: Date, format: "dd/mm/yyyy" },
      { value: l.hora },
      { value: l.descricao },
      { value: l.tipo },
      { value: l.categoria },
      { value: l.pessoa },
      { value: l.conta },
      { value: l.empreendimento },
      { value: l.centro },
      { value: l.forma },
      { value: l.valor / 100, type: Number, format: "#,##0.00" },
      { value: l.nota },
    ];
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return escrever([cab, ...linhas] as any, {
    columns: [
      { width: 12 },
      { width: 7 },
      { width: 36 },
      { width: 14 },
      { width: 22 },
      { width: 16 },
      { width: 16 },
      { width: 24 },
      { width: 18 },
      { width: 20 },
      { width: 12 },
      { width: 30 },
    ],
  }).toBlob();
}

export function baixar(nome: string, conteudo: Blob | string, tipo = "text/csv;charset=utf-8") {
  const blob = typeof conteudo === "string" ? new Blob([conteudo], { type: tipo }) : conteudo;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
