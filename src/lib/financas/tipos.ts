export type TipoMovimento = "entrada" | "saida" | "investimento" | "transferencia";
export type FormaPagamento = "pix" | "debito" | "credito" | "dinheiro" | "boleto" | "outro";
export const FORMAS_PAGAMENTO: Record<FormaPagamento, string> = {
  pix: "Pix",
  credito: "Crédito",
  debito: "Débito",
  dinheiro: "Dinheiro",
  boleto: "Boleto",
  outro: "Outra",
};
export type ModoCartao = "por_compra" | "so_fatura";
export type Origem = "manual" | "print" | "extrato" | "planilha" | "recorrencia" | "api";

/** Forma mínima de uma transação usada pelos cálculos (independente do banco). */
export interface Movimento {
  id: string;
  tipo: TipoMovimento;
  valorCentavos: number; // sempre positivo
  data: string | null; // aaaa-mm-dd; null = data pendente
  descricao: string;
  categoria?: string | null;
  pessoa?: string | null;
  formaPagamento?: FormaPagamento | null;
  /** Saída que é o pagamento da fatura do cartão. */
  ehPagamentoFatura?: boolean;
  /** Entrada que devolve parte de um gasto (abate o gasto em vez de ser renda). */
  reembolsoDeId?: string | null;
  contaId?: string | null;
  /** Nomes do empreendimento (obra, imóvel) e do centro de custo. */
  empreendimento?: string | null;
  centroCusto?: string | null;
}
