// Planilhas CSV dos relatórios. Recebem as mesmas linhas que a tela mostra.
import { tabelaCSV } from "./exportar";
import { formatarData } from "./financas/datas";
import { agrupar, dataReferencia, ehContaAPagarOuReceber, rotuloSituacao, situacaoDe, type Fluxo, type LinhaGerencial } from "./financas/gerencial";
import type { TransacaoVista } from "./tipos-app";

export const dataCSV = (iso: string | null) => (iso ? formatarData(iso) : "");

export function csvContas(contas: TransacaoVista[], hoje: string): string {
  return tabelaCSV(
    ["Vencimento", "Pagamento", "Situação", "Tipo", "Descrição", "Cliente ou fornecedor", "Categoria", "Centro de custo", "Empreendimento", "Conta", "Valor"],
    contas.map((t) => [
      dataCSV(t.vencimento ?? dataReferencia(t)),
      t.status === "pago" ? dataCSV(t.data) : "",
      rotuloSituacao(situacaoDe(t, hoje), t.tipo),
      t.tipo === "saida" ? "A pagar" : "A receber",
      t.descricao,
      t.pessoa,
      t.categoria,
      t.centroCusto,
      t.empreendimento,
      t.contaNome ?? "",
      t.valorCentavos,
    ]),
  );
}

// ---------------------------------------------------------------- relatórios
export const RELATORIOS = {
  fluxo: "Fluxo de caixa",
  pagar: "Contas a pagar",
  receber: "Contas a receber",
  lancamentos: "Lançamentos",
  categorias: "Por categoria",
  centros: "Por centro de custo",
  empreendimentos: "Por empreendimento",
} as const;
export type Relatorio = keyof typeof RELATORIOS;
export const lerRelatorio = (v: unknown): Relatorio => (typeof v === "string" && Object.hasOwn(RELATORIOS, v) ? (v as Relatorio) : "fluxo");

export const NATUREZA: Record<LinhaGerencial["natureza"], string> = {
  receita: "Receita",
  despesa: "Despesa",
  investimento: "Investimento",
  transferencia: "Transferência",
  fatura: "Pagamento de fatura",
};
export const GRUPOS = {
  categorias: { por: "categoria", coluna: "Categoria" },
  centros: { por: "centro", coluna: "Centro de custo" },
  empreendimentos: { por: "empreendimento", coluna: "Empreendimento" },
} as const;

export const contasDoRelatorio = (linhas: LinhaGerencial[], rel: "pagar" | "receber") =>
  linhas.filter((l) => l.t.tipo === (rel === "pagar" ? "saida" : "entrada") && ehContaAPagarOuReceber(l.t)).map((l) => l.t);

export function csvDoRelatorio(rel: Relatorio, d: { linhas: LinhaGerencial[]; fluxo: Fluxo }, hoje: string): string {
  if (rel === "pagar" || rel === "receber") return csvContas(contasDoRelatorio(d.linhas, rel), hoje);
  if (rel === "fluxo")
    return tabelaCSV(
      ["Início", "Fim", "Entradas realizadas", "Entradas previstas", "Saídas realizadas", "Saídas previstas", "Saldo no fim"],
      d.fluxo.faixas.map((f) => [dataCSV(f.inicio), dataCSV(f.fim), f.entradas.realizado, f.entradas.previsto, f.saidas.realizado, f.saidas.previsto, f.saldo]),
    );
  if (rel === "lancamentos")
    return tabelaCSV(
      [
        "Data",
        "Vencimento",
        "Realizado",
        "Tipo",
        "Descrição",
        "Cliente ou fornecedor",
        "Categoria",
        "Centro de custo",
        "Empreendimento",
        "Conta",
        "Conferido",
        "Valor",
      ],
      d.linhas.map((l) => [
        dataCSV(l.ref),
        dataCSV(l.t.vencimento),
        l.realizado ? "Sim" : "Não",
        NATUREZA[l.natureza],
        l.t.descricao,
        l.t.pessoa,
        l.t.categoria,
        l.t.centroCusto,
        l.t.empreendimento,
        l.t.contaNome,
        l.t.conferido ? "Sim" : "Não",
        // Saída negativa: somar receitas e despesas dá o resultado do período.
        l.natureza === "receita" ? l.valor : -l.valor,
      ]),
    );
  return tabelaCSV(
    [GRUPOS[rel].coluna, "Receitas realizadas", "Receitas previstas", "Despesas realizadas", "Despesas previstas"],
    agrupar(d.linhas, GRUPOS[rel].por).map((g) => [g.nome, g.receitas.realizado, g.receitas.previsto, g.despesas.realizado, g.despesas.previsto]),
  );
}
