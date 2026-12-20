// Planilhas CSV dos relatórios. Recebem as mesmas linhas que a tela mostra.
import { tabelaCSV } from "./exportar";
import { formatarData } from "./financas/datas";
import { dataReferencia, rotuloSituacao, situacaoDe } from "./financas/gerencial";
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
